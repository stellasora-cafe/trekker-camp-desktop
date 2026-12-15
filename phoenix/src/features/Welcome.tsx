// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import {
  Canvas, computed, createAnimatedValue, effect, List, Scroll, signal, Text, untracked,
  View, windowSize, type ScrollRef, type WheelEvent,
} from "nsh";
import { reduceMotion } from "../ui/preferences";
import type { AppModel } from "../app/model";
import type { Note } from "../camp/types";
import { ManagedImage as Image } from "../ui/ManagedImage";
import { mediaHidden, MotionCovered } from "../ui/media";
import { CampMark } from "../ui/Avatar";
import wordmark from "../ui/branding/wordmark-light-v1.png";
import { Button, ControlPrefix, FadeIn, Icon, Loading, MenuAction, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { center, colors, fill, row, scrollbar, sheet, type } from "../ui/theme";
import { plainDescription } from "../ui/time";
import { Media } from "./Media";
import { PhotoPreview } from "./MediaViewer";
import { NewNotes, timelineViewport } from "./StreamingTimeline";
import { NoteCard } from "./NoteCard";
import { Reactions } from "./Reactions";
import { VisitorChart } from "./VisitorChart";

const floating = () => ({ ...sheet(), boxShadow: "0 12px 32px rgba(0,0,0,0.25)" });

const inset = 128;
const gap = 16;
const period = 30_000;

function isPublic(note: Note) {
  return note.visibility === "public" && !note.isHidden && !note.deletedAt;
}

function guestPost(note: Note) {
  return isPublic(note) && (!note.reply || isPublic(note.reply)) && (!note.renote || isPublic(note.renote));
}

// The first pass includes the top padding. Each subsequent pass advances one
// copy, ending exactly where the next copy reaches the top of the viewport.
export function featuredPass(height: number, intro: boolean, offset: number) {
  const start = intro ? 0 : -inset;
  const end = -(height + gap + inset);
  const from = Math.max(end, Math.min(start, offset));
  return { from, end, duration: period * (from - end) / (start - end) };
}

function FeaturedCard(p: {
  app: AppModel; note: Note; expanded: boolean; toggle(): void; hover(value: boolean): void;
}) {
  const prefix = ControlPrefix();
  const warning = () => p.note.cw != null || !!p.note.channel?.isSensitive;
  const clipped = signal(false);
  const files = computed(() => p.note.files?.slice(0, 4) ?? []);
  const reactions = computed(() => ({
    ...p.note, reactions: Object.fromEntries(Object.entries(p.note.reactions ?? {}).slice(0, 16)),
  }));
  const details = () => [
    p.note.text && p.note.text.length + " 个字符", p.note.renote && "引用",
    p.note.files?.length && p.note.files.length + " 个文件", p.note.poll && "投票",
  ].filter(Boolean).join(" / ");
  const open = (id: string) => p.app.openExternal(p.app.origin() + "/notes/" + encodeURIComponent(id));
  return (
    <View testID={prefix() + "featured-" + p.note.id} selectable
      onMouseEnter={() => p.hover(true)} onMouseLeave={() => p.hover(false)}
      style={{ ...sheet(), padding: 16, maxWidth: 500, borderRadius: 16, flexShrink: 0 }}>
      <If when={warning()}>
        <View style={{ minWidth: 250, maxWidth: 468 }}>
          <RichText align="right" author={p.note.user} text={p.note.cw || "内容预警"} emojis={p.note.emojis}
            origin={p.app.origin()} open={p.app.openExternal} />
          <Button round label={p.expanded ? "隐藏" : "查看更多"} testID={prefix() + "cw-" + p.note.id}
            suffix={!p.expanded && details() ? " (" + details() + ")" : ""}
            style={{ height: 29, marginVertical: 4, alignSelf: "stretch" }}
            textStyle={{ fontSize: 12.6 }} onPress={p.toggle} />
        </View>
      </If>
      <If when={!warning() || p.expanded}>
        <View style={{ maxHeight: warning() ? undefined : 200, maxWidth: 468, overflow: "hidden" }}>
          <View style={{ flexShrink: 0 }} onLayout={e => clipped.set(e.bounds.size.height > 200)}>
            <If when={p.note.replyId}>
              <Tool icon="arrow-back-up" size={20} glyph={14} style={{ alignSelf: "flex-end" }}
                label="查看回复的帖子" testID={prefix() + "reply-" + p.note.id} onPress={() => open(p.note.replyId!)} />
            </If>
            <If when={p.note.text}>
              <RichText align="right" author={p.note.user} text={p.note.text!} emojis={p.note.emojis}
                origin={p.app.origin()} open={p.app.openExternal} />
            </If>
            <If when={p.note.renoteId}>
              <Button flat label="RN: ..." style={{ height: 21, paddingHorizontal: 0, alignSelf: "flex-end" }}
                textStyle={{ color: colors().renote }} testID={prefix() + "renote-" + p.note.id}
                onPress={() => open(p.note.renoteId!)} />
            </If>
          </View>
          <If when={!warning() && clipped()}>
            <View accessibilityElementsHidden style={{ position: "absolute", bottom: 0, left: 0, right: 0,
              height: 64, pointerEvents: "none",
              backgroundImage: "linear-gradient(0deg, " + colors().panel + ", " + colors().panel + "00)" }} />
          </If>
        </View>
        <If when={files().length > 0}>
          <View style={{ minWidth: 250, maxWidth: 468 }}><Media app={p.app} files={files()} compact /></View>
        </If>
      </If>
      <If when={p.note.reactionCount > 0}>
        <View style={{ marginTop: 16, marginHorizontal: -16, marginBottom: -8, paddingHorizontal: 16,
          paddingTop: 2, borderTopWidth: 1, borderTopColor: colors().divider }}>
          <Reactions app={p.app} note={reactions()} guest />
        </View>
      </If>
    </View>
  );
}

function Featured(p: { app: AppModel; wheel(e: WheelEvent): void }) {
  const photos = PhotoPreview();
  const height = signal(0);
  const hovering = signal(false);
  const focused = signal(false);
  const revealed = signal(new Set<Note>());
  const cards = computed(() => p.app.featured().filter(guestPost));
  const scrolling = () => height() > windowSize().height && !reduceMotion();
  const offset = createAnimatedValue(0);
  let intro = true;
  let paused: ReturnType<typeof offset.stop> | undefined;
  effect(() => {
    if (!mediaHidden()) return;
    hovering.set(false);
    revealed.set(new Set());
  });
  effect(() => {
    const size = height();
    if (!scrolling()) {
      intro = true;
      paused = undefined;
      offset.set(0);
      return;
    }
    if (mediaHidden() || hovering() || focused() || photos.active()) return;
    let current = true;
    const play = async (value: number) => {
      if (!current) return;
      paused = undefined;
      const { from, end, duration } = featuredPass(size, intro, value);
      if (duration > 0) {
        const result = await offset.keyframes([from, end], { duration, easing: "linear" });
        if (!current || !result.finished) return;
      }
      intro = false;
      void offset.keyframes([-inset, end], { duration: period, easing: "linear", iterations: "infinite" });
    };
    if (paused) void paused.then(({ value }) => play(value));
    else void play(0);
    return () => {
      current = false;
      paused = offset.stop();
    };
  });
  function toggle(note: Note) {
    const next = new Set(revealed());
    if (!next.delete(note)) next.add(note);
    revealed.set(next);
  }
  return (
    <View testID="guest-featured" onWheel={p.wheel} onFocusIn={() => focused.set(true)} onFocusOut={() => focused.set(false)}
      style={{ position: "absolute", top: 0, bottom: 0, width: 500, right: 64, paddingVertical: inset,
        overflow: "hidden", pointerEvents: "box-none",
        maskImage: "linear-gradient(180deg, transparent, #000000 128px, #000000 " +
          Math.max(inset, windowSize().height - inset) + "px, transparent)" }}>
      <View style={{ gap, flexShrink: 0, transform: [{ translateY: offset }], pointerEvents: "box-none" }}>
        <Each of={scrolling() ? ["guest-", "guest-loop-"] : ["guest-"]} key={prefix => prefix}>
          {prefix => (
            <ControlPrefix.Provider value={prefix}>
              <View onLayout={e => { if (prefix() === "guest-") height.set(e.bounds.size.height); }}
                accessibilityElementsHidden={prefix() !== "guest-"}
                style={{ gap, alignItems: "flex-end", flexShrink: 0, pointerEvents: "box-none" }}>
                <Each of={cards()} key={note => note.id}>
                  {note => <FeaturedCard app={p.app} note={note()} expanded={revealed().has(note())}
                    toggle={() => toggle(note())} hover={hovering.set} />}
                </Each>
              </View>
            </ControlPrefix.Provider>
          )}
        </Each>
      </View>
    </View>
  );
}

function Backdrop(p: { app: AppModel }) {
  const fallback = signal("");
  const logo = () => p.app.asset("/client-assets/trekker-camp/branding/wordmark-light-v1.png");
  return (
    <View style={[fill, { pointerEvents: "none", backgroundColor: colors().bg }]}>
      <If when={p.app.site().backgroundImageUrl}>
        <Image testID="guest-background" accessibilityElementsHidden src={p.app.site().backgroundImageUrl}
          style={[fill, { left: "20%", objectFit: "cover" }]} />
      </If>
      <Canvas accessibilityElementsHidden style={fill} draw={(cx, { width, height }) => {
        for (const [top, bottom, opacity] of [[0.45, 0.20, 1], [0.25, 0.35, 0.5]]) {
          cx.beginPath();
          cx.moveTo(0, 0);
          cx.lineTo(width * top, 0);
          cx.lineTo(width * bottom, height);
          cx.lineTo(0, height);
          cx.closePath();
          cx.globalAlpha = opacity;
          cx.fillStyle = colors().accent;
          cx.fill();
        }
      }} />
      <Image src={!logo() || logo() === fallback() ? wordmark : logo()} placeholder={wordmark} onError={() => fallback.set(logo())}
        accessibilityLabel="旅人营地" style={{ position: "absolute", left: 36, top: 36,
          width: windowSize().width <= 450 ? 160 : 200, aspectRatio: 2164 / 727, objectFit: "contain" }} />
    </View>
  );
}

function Count(p: { label: string; value: number }) {
  const count = signal(0);
  effect(() => {
    const to = p.value;
    if (reduceMotion() || mediaHidden()) return count.set(to);
    const from = untracked(count);
    let id = 0;
    let start: number | undefined;
    function frame(time: number) {
      start ??= time;
      const progress = Math.min(1, (time - start) / 500);
      count.set(Math.floor(from + (to - from) * progress));
      if (progress < 1) id = requestAnimationFrame(frame);
    }
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  });
  return (
    <View style={{ ...floating(), flex: 1, height: 72, justifyContent: "center", paddingHorizontal: 20 }}>
      <Text style={[type(12.6), { opacity: 0.7 }]}>{p.label}</Text>
      <Text style={[type(18, colors().accent, 700), { lineHeight: 23 }]}>{count().toLocaleString()}</Text>
    </View>
  );
}

function AuthActions(p: { app: AppModel }) {
  const app = p.app;
  return (
    <View style={{ gap: 10, marginTop: 32 }}>
      <If when={app.auth() === "restoring"}><Loading label="正在连接营地…" /></If>
      <If when={app.auth() === "guest"}>
        <If when={!app.site().registrationOpen}>
          <View style={[row, { gap: 4, paddingHorizontal: 14, paddingVertical: 12,
            marginBottom: 22, borderRadius: 12, backgroundColor: colors().warningBg }]}>
            <Icon name="alert-triangle" size={12.6} color={colors().warning} />
            <Text style={[type(12.6, colors().warning), { lineHeight: 17.33, flexShrink: 1 }]}>此服务器目前只允许拥有邀请码的人注册。</Text>
          </View>
        </If>
        <Button round primary label="注册" testID="register" style={{ height: 42 }}
          onPress={() => app.openExternal(app.origin() + "/")} />
        <Button round label="登录" testID="login" style={{ height: 42 }} onPress={app.login} />
      </If>
      <If when={app.auth() === "waiting"}>
        <FadeIn style={{ gap: 10 }}>
          <View style={[center, { gap: 10, marginBottom: 8 }]}>
            <Icon name="external-link" color={colors().accent} size={40} />
            <Text style={type(13)}>请在浏览器中确认登录，完成后会自动返回营地。</Text>
          </View>
          <Button label="重新打开浏览器" round primary testID="login-reopen" onPress={app.reopenLogin} />
          <Button label="取消" round testID="login-cancel" onPress={app.cancelLogin} />
        </FadeIn>
      </If>
      <If when={app.auth() === "incompatible"}>
        <Text style={type(14, colors().warning)}>此版本暂时无法连接营地，请更新桌面客户端。</Text>
        <Button label="在浏览器中打开营地" round primary icon="external-link" onPress={() => app.openExternal(app.origin())} />
        <Button label="重试" round icon="refresh" onPress={app.retry} />
      </If>
    </View>
  );
}

function WelcomeMenu(p: { app: AppModel }) {
  const app = p.app;
  const local = () => app.origin().startsWith("http://");
  return (
    <View style={{ position: "absolute", top: 16, right: 16 }}>
      <Popup width={248} trigger={toggle => <Tool label="菜单" testID="guest-menu" icon="dots" size={32} glyph={18}
        style={{ borderRadius: 8 }} onPress={toggle} />}>
        {close => (
          <View>
            <Text style={[type(12), { padding: 10, opacity: 0.7, numberOfLines: 1 }]}>{app.origin()}</Text>
            <MenuAction label="在浏览器中打开" icon="external-link" onPress={() => { close(); app.openExternal(app.origin()); }} />
            <MenuAction label={local() ? "切换到旅人营地" : "切换到本地营地"} icon="switch-horizontal"
              testID="switch-site" disabled={app.auth() === "waiting" || app.auth() === "restoring"}
              onPress={() => { close(); app.switchSite(); }} />
            <MenuAction label="检查前端更新" icon="cloud-download" onPress={() => { close(); app.checkUpdate(); }} />
            <MenuAction label="退出" icon="power" onPress={app.quit} />
          </View>
        )}
      </Popup>
    </View>
  );
}

function GuestTimeline(p: { app: AppModel }) {
  const app = p.app;
  const viewport = timelineViewport(app);
  const notes = computed(() => app.notes().filter(guestPost));
  return (
    <View style={floating()}>
      <View style={[row, { paddingHorizontal: 16, height: 44, justifyContent: "space-between" }]}>
        <Text style={type()}>看看时间线</Text>
      </View>
      <View style={{ overflow: "hidden", height: 350, borderBottomLeftRadius: 12, borderBottomRightRadius: 12 }}>
        <List testID="guest-timeline" ref={viewport.bind} onScroll={e => viewport.scroll(e.offset.y)} style={{ flex: 1 }} scrollbar={scrollbar()}
          smoothWheel each={notes()} keyExtractor={note => note.id} estimatedItemSize={112}
          onLoadMore={app.loadMore} loadMoreThreshold={0.75}
          onLoadMoreAtStart={app.loadNewer} loadMoreAtStartThreshold={0.75}
          header={() => (
            <If when={app.hasNewer()}>
              <Button flat label="查看较新帖子" testID="guest-newer" busy={app.loadingMore()} onPress={app.loadNewer} />
            </If>
          )} footer={() => (
            <If when={app.hasMore()}>
              <Button flat label="加载更多" testID="guest-more" busy={app.loadingMore()} onPress={app.loadMore} />
            </If>
          )}>
          {note => {
            const motion = viewport.arrival(note().id);
            return (
              <View style={[motion, { borderTopWidth: 1, borderTopColor: colors().divider }]}>
                <NoteCard app={app} note={note()} guest />
              </View>
            );
          }}
        </List>
        <NewNotes count={app.pendingCount()} testID="guest-new" onPress={viewport.release} />
      </View>
    </View>
  );
}

export function Welcome(p: { app: AppModel }) {
  const app = p.app;
  const site = app.site;
  const photos = PhotoPreview();
  const wide = () => windowSize().width > 1200;
  let page: ScrollRef;
  let top = 0;
  function wheel(event: WheelEvent) {
    const delta = event.delta.y * (event.deltaMode === "lines" ? 40 : 1);
    page.scrollTo({ y: Math.max(0, top + delta), animated: false });
  }
  return (
    <MotionCovered.Provider value={() => photos.active() || mediaHidden()}>
    <View style={{ flex: 1 }}>
      <Backdrop app={app} />
      <Scroll testID="guest-scroll" ref={ref => { page = ref; }} onScroll={e => { top = e.offset.y; }}
        scrollbar={scrollbar()} smoothWheel style={{ flex: 1 }}
        contentStyle={{ alignItems: wide() ? "flex-start" : "center",
          paddingLeft: wide() ? 128 : 0, paddingTop: 132, paddingBottom: 100 }}>
        <View testID="guest-dashboard" style={{ width: Math.min(430, windowSize().width - 32), gap: 16 }}>
          <View style={{ ...floating(), paddingHorizontal: 32, paddingTop: 52, paddingBottom: 32 }}>
            <View style={{ position: "absolute", alignSelf: "center", top: -47, boxShadow: "0 2px 12px rgba(0,0,0,0.4)" }}>
              <CampMark src={site().iconUrl} size={85} />
            </View>
            <Text role="header" accessibilityLevel={1} style={[type(19.6, colors().fg, 700),
              { textAlign: "center", lineHeight: 28 }]}>{site().name}</Text>
            <Text style={[type(14), { textAlign: "center", marginTop: 22 }]}>{plainDescription(site().description)}</Text>
            <AuthActions app={app} />
            <WelcomeMenu app={app} />
          </View>
          <If when={site().usersCount != null && site().notesCount != null}>
            <View testID="guest-stats" style={[row, { gap: 16 }]}>
              <Count value={site().usersCount!} label="魔王" />
              <Count value={site().notesCount!} label="帖子" />
            </View>
          </If>
          <If when={site().showTimelineForVisitor && (app.notes().some(guestPost) || app.pendingCount() > 0)}>
            <GuestTimeline app={app} />
          </If>
          <If when={site().showActivitiesForVisitor}><VisitorChart app={app} /></If>
        </View>
      </Scroll>
      <If when={wide() && app.featured().some(guestPost)}><Featured app={app} wheel={wheel} /></If>
      <View desktop={{ windowDrag: true }} style={{ position: "absolute", left: 0, top: 0, right: 132, height: 50 }} />
    </View>
    </MotionCovered.Provider>
  );
}
