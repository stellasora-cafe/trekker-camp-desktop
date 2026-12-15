// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, effect, keymap, network, platform, signal, Text, View, windowSize, type ListRef } from "nsh";
import type { AppModel } from "../app/model";
import { Icon, Tool } from "../ui/control";
import { Toast, WaitingDialog } from "../ui/Feedback";
import { Ask, Preferences, type PreferenceQuestion } from "../ui/preferences";
import { Confirm } from "../ui/Confirm";
import { EmojiMute } from "../ui/emojiMute";
import { FrameButtons, ResizeEdges } from "../ui/Frame";
import { Clock } from "../ui/time";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { Assets, Collapsed, colors, Font, focus, hasWidgets, row, sheet, type } from "../ui/theme";
import { Browse } from "./Browse";
import { Deck } from "./Deck";
import { Composer } from "./Composer";
import { MediaViewer, PhotoPreview } from "./MediaViewer";
import { Navigation, NavigationGrip } from "./Navigation";
import { NotificationsPage } from "./Notifications";
import { Detail, PageHeader, Paper, Timeline } from "./Reading";
import { Settings } from "./Settings";
import { Welcome } from "./Welcome";
import { Widgets } from "./Widgets";
import { WebPage } from "./WebPage";
import { Statusbars } from "./Statusbar";

function Workspace(p: { app: AppModel }) {
  const app = p.app;
  const photos = PhotoPreview();
  const deck = () => app.ui().ui === "deck";
  const deckHome = () => deck() && (app.page() === "timeline" || (app.page() === "compose" && !app.browsePath() && !app.detail()));
  const collapsed = () => app.ui().menuDisplay === "sideIcon";
  const toggle = () => app.setUi({ menuDisplay: collapsed() ? "sideFull" : "sideIcon" });
  let list: ListRef | undefined;
  const top = () => list?.scrollToOffset({ offset: 0, animated: true });
  cleanup(keymap.bind("mod+n", () => { if (!photos.active()) app.showComposer(); }, { when: "notEditing" }));
  const canNavigate = () => !photos.active() && app.page() !== "compose";
  cleanup(keymap.bind("mod+k", () => { if (canNavigate()) app.openPage("/search"); }, { when: "notEditing" }));
  cleanup(keymap.bind("alt+left", () => { if (canNavigate() && app.page() !== "timeline") app.back(); }, { when: "notEditing" }));
  cleanup(keymap.bind("mod+r", () => { if (canNavigate()) app.reload(); }, { when: "notEditing" }));
  return (
    <Collapsed.Provider value={collapsed}>
      <MotionCovered.Provider value={() => app.page() === "compose" || photos.active()}>
        {/* GTK can filter this layer, but cannot sample the backdrop of its sibling. */}
        <View style={{ flex: 1, flexDirection: "row",
          filter: app.ui().useBlurEffect && (photos.active() || (platform.os === "linux" && app.page() === "compose")) ? "blur(4px)" : "none" }}>
          <Navigation app={app} toggle={toggle} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <If when={app.ui().statusbars.length > 0}>
              <View style={{ paddingRight: hasWidgets() ? 0 : 132 }}><Statusbars app={app} /></View>
            </If>
            <If when={deckHome()}>
              <MediaActive.Provider value={() => app.page() === "timeline"}>
                <Each of={[app.pageRevision()]} key={revision => revision}>{() => <Deck app={app} />}</Each>
              </MediaActive.Provider>
            </If>
            <View style={{ flex: 1, minWidth: 0, display: deckHome() ? "none" : "flex", flexDirection: "column" }}>
              <PageHeader app={app} onTop={top} />
              <View style={{ flex: 1, overflow: "hidden" }}>
                <Paper />
                <If when={!deck()}>
                  <MediaActive.Provider value={() => app.page() === "timeline" || (app.page() === "compose" && !app.browsePath())}>
                    <Timeline app={app} onList={ref => { list = ref; }} />
                  </MediaActive.Provider>
                </If>
                <Each of={[app.pageRevision()]} key={revision => revision}>{() => <Browse app={app} />}</Each>
                <Each of={app.page() === "web" ? [{ path: app.browsePath(), revision: app.pageRevision() }] : []}
                  key={value => value.revision + ":" + value.path}>
                  {value => <WebPage app={app} path={value().path} />}
                </Each>
                <Each of={app.page() === "settings" ? [app.pageRevision()] : []} key={revision => revision}>
                  {() => <Settings app={app} />}
                </Each>
                <If when={app.page() === "detail" || (app.page() === "compose" && !!app.detail())}><Detail app={app} /></If>
                <If when={app.page() === "notifications"}><NotificationsPage app={app} /></If>
              </View>
            </View>
          </View>
          <If when={hasWidgets()}><Widgets app={app} /></If>
          <NavigationGrip toggle={toggle} app={app} />
        </View>
      </MotionCovered.Provider>
      <If when={app.page() === "compose"}><Composer app={app} /></If>
    </Collapsed.Provider>
  );
}

// MkOfflineGate.vue tracks API availability independently of the streaming socket.
function DesktopStatus(p: { app: AppModel }) {
  const app = p.app;
  const offline = () => !network().online || app.unavailable();
  const ready = () => app.update().stage === "ready";
  const available = () => app.auth() === "signedIn" || app.auth() === "guest";
  effect(() => {
    if (!available() || mediaHidden() || !app.unavailable() || !network().online || app.error()) return;
    const timer = setInterval(app.reconnect, 15000);
    return () => clearInterval(timer);
  });
  return (
    <If when={!mediaHidden() && !app.error() && app.page() !== "compose" &&
      ((available() && offline()) || (ready() && app.page() !== "settings"))}>
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 16, alignItems: "center", pointerEvents: "box-none" }}>
        <View testID="desktop-status" style={[sheet(), row, { gap: 16, maxWidth: windowSize().width - 48,
          paddingVertical: 12, paddingHorizontal: 18, boxShadow: "0 2px 12px " + colors().shadow }]}>
          <Text accessibilityLiveRegion="polite" style={[type(14), { flexShrink: 1 }]}>
            {offline() ? "连接已断开，正在尝试重连。" : "新版本已就绪，将在下次启动时生效。"}
          </Text>
          <View role="button" testID={ready() ? "apply-update" : "reconnect"} focusVisibleStyle={focus()}
            accessibilityLabel={ready() ? "刷新并更新" : "刷新"} onPress={() => ready() ? app.applyUpdate() : app.reconnect()}
            style={[row, { gap: 4, cursor: "pointer" }]} hoverStyle={{ opacity: 0.8 }}>
            <Icon name="refresh" size={14} color={colors().accent} />
            <Text style={type(14, colors().accent)}>{ready() ? "刷新并更新" : "刷新"}</Text>
          </View>
        </View>
      </View>
    </If>
  );
}

function Alerts(p: { app: AppModel }) {
  const app = p.app;
  const warning = () => app.page() !== "compose" && app.error();
  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: 66, alignItems: "center", pointerEvents: "box-none" }}>
      <If when={warning()}>
        <View testID="notice-error" style={[sheet(), row, { width: Math.min(420, windowSize().width - 32), gap: 10,
          borderRadius: 8, padding: 12, boxShadow: "0 4px 16px rgba(0,0,0,0.24)", pointerEvents: "box-none" }]}>
          <Icon name="alert-circle" color={colors().error} />
          <Text accessibilityLiveRegion="assertive" style={[type(13), { flex: 1, textAlign: "center", pointerEvents: "none" }]}>{app.error()}</Text>
          <If when={app.page() !== "browse"}>
            <Tool icon="refresh" label="重试" testID="retry" size={28} onPress={app.retry} />
          </If>
          <Tool icon="x" label="关闭提示" testID="dismiss" size={28} onPress={app.dismiss} />
        </View>
      </If>
      <If when={!warning() && app.message()}>
        <Each of={[app.message()]} key={text => text}>{text => <Toast text={text()} />}</Each>
      </If>
    </View>
  );
}

export function CampView(p: { app: AppModel }) {
  const app = p.app;
  const question = signal<PreferenceQuestion | null>(null);
  effect(() => {
    app.account()?.id;
    app.page();
    app.browsePath();
    question.set(null);
  });
  const clock = signal(Date.now());
  // A newly mounted note may be newer than the last shared tick.
  const now = () => mediaHidden() ? clock() : Math.max(clock(), Date.now());
  effect(() => {
    if (mediaHidden()) return;
    clock.set(Date.now());
    const timer = setInterval(() => clock.set(Date.now()), 10000);
    return () => clearInterval(timer);
  });
  return (
    <Ask.Provider value={value => question.set(value)}>
    <Preferences.Provider value={app.ui}>
    <Assets.Provider value={app.asset}>
      <Font.Provider value={app.fontFamily}>
      <Clock.Provider value={now}>
      <EmojiMute.Provider value={app.emojiMute}>
        <View style={{ flex: 1, backgroundColor: colors().bg, overflow: "hidden" }}>
          <MediaViewer app={app}>
            <If when={app.auth() === "signedIn" && app.account()} else={<Welcome app={app} />}>
              <Workspace app={app} />
            </If>
          </MediaViewer>
          <DesktopStatus app={app} />
          <Alerts app={app} />
          <If when={app.waiting()}>
            <WaitingDialog success={app.waiting() === "success"} done={app.closeWaiting} />
          </If>
          <If when={app.emojiMute.question()}>
            {message => (
              <Confirm id="emoji-mute" label="表情显示设置" description={message()}
                cancel={app.emojiMute.cancel} confirm={app.emojiMute.confirm}>
                <Text style={type(14)}>{message()}</Text>
              </Confirm>
            )}
          </If>
          <If when={question()}>
            {request => (
              <Confirm id={request().id} label={request().text} description={request().text}
                cancel={() => question.set(null)} confirm={() => {
                  const action = request();
                  question.set(null);
                  action.confirm();
                }}>
                <Text style={type(14)}>{request().text}</Text>
              </Confirm>
            )}
          </If>
          <FrameButtons />
          <ResizeEdges />
        </View>
      </EmojiMute.Provider>
      </Clock.Provider>
    </Font.Provider>
    </Assets.Provider>
    </Preferences.Provider>
    </Ask.Provider>
  );
}
