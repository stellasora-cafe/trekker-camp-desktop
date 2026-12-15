// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, signal, Text, View, windowSize, type Accessor } from "nsh";
import { Input } from "nsh/base";
import type { AppModel } from "../app/model";
import {
  clockDefaults, rssDefaults, widgetOptions, type BirthdayPeriod, type ClockOptions, type DesktopWidget, type WidgetOptions,
} from "../platform/widgets";
import { Button, Icon, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { colors, row, scrollbar, type } from "../ui/theme";
import { Panel } from "./ComposerDialogs";
import { notificationLabels, notificationTypes } from "./NotificationFilter";

const headers: DesktopWidget[] = ["notifications", "activity", "memo", "timeline", "photos", "rss", "rssTicker", "chat", "userList", "birthdayFollowings", "serverMetric", "clicker"];
const backgrounds: DesktopWidget[] = ["activity", "photos", "clock", "digitalClock", "unixClock", "onlineUsers", "rssTicker", "serverMetric", "jobQueue", "aichan"];
export const canConfigure = (id: DesktopWidget) => id === "slideshow" || headers.includes(id) || backgrounds.includes(id);
export const headerVisible = (id: DesktopWidget, o: WidgetOptions) =>
  id === "clicker" ? o.clicker?.showHeader === true : headers.includes(id) && !(o.hiddenHeaders ?? ["rssTicker"]).includes(id);
export const backgroundVisible = (id: DesktopWidget, o: WidgetOptions) =>
  !(o.transparent ?? ["onlineUsers"]).includes(id);
const changedList = (list: DesktopWidget[], id: DesktopWidget, on: boolean) =>
  on ? [...list.filter(name => name !== id), id] : list.filter(name => name !== id);

export function WidgetNotificationSelect(p: { app: AppModel; close(): void }) {
  const excluded = signal(p.app.widgetOptions().notifications?.excludeTypes ?? []);
  function confirm() {
    const prefs = p.app.widgetOptions();
    const excludeTypes = notificationTypes.filter(id => excluded().includes(id));
    p.app.setWidgetOptions({ ...prefs, notifications: { height: prefs.notifications?.height ?? 300, excludeTypes } });
    p.close();
  }
  return <Panel title="通知设置" width={400} close={p.close} confirm={confirm} confirmLabel="完成" showConfirmLabel testID="widget-notifications-confirm">
    <Scroll testID="widget-notifications-select" smoothWheel scrollbar={scrollbar()}
      style={{ height: Math.min(394, windowSize().height - 104) }} contentStyle={{ padding: 20, gap: 16 }}>
      <View style={[row, { gap: 4, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: colors().infoBg, borderRadius: 12 }]}>
        <Icon name="info-circle" size={14} color={colors().info} />
        <Text style={[type(12.6, colors().info), { flex: 1 }]}>选择要显示的通知类型。</Text>
      </View>
      <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
        <Button label="禁用全部" testID="widget-notifications-none" onPress={() => excluded.set(notificationTypes)} />
        <Button label="启用全部" testID="widget-notifications-all" onPress={() => excluded.set([])} />
      </View>
      <Each of={notificationTypes} key={id => id}>{id =>
        <Switch testID={"widget-notifications-type-" + id()} label={notificationLabels[id()]} enabled={!excluded().includes(id())}
          onPress={() => excluded.update(items => items.includes(id()) ? items.filter(item => item !== id()) : [...items, id()])} />
      }</Each>
    </Scroll>
  </Panel>;
}

function Field(p: { name: string; label: string; text: string; change(value: string): void }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={type(12, colors().navText)}>{p.label}</Text>
      <Input accessibilityLabel={p.label} testID={"widget-field-" + p.name} value={p.text} onChange={e => p.change(e.value)}
        style={{ ...type(14), height: 37, caretColor: colors().accent, borderWidth: 1,
          borderColor: colors().border, borderRadius: 6, paddingHorizontal: 9 }} />
    </View>
  );
}

function Pick<T extends string | number>(p: {
  name: string; label: string; value: T; items: [T, string][]; choose(value: T): void;
}) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={type(12, colors().navText)}>{p.label}</Text>
      <View style={[row, { gap: 4, flexWrap: "wrap" }]}>
        <Each of={p.items} key={item => String(item[0])}>{item => (
          <Button label={item()[1]} style={{ height: 31, paddingHorizontal: 8 }} textStyle={{ fontSize: 12 }}
            testID={"widget-option-" + p.name + "-" + item()[0]} primary={p.value === item()[0]} onPress={() => p.choose(item()[0])} />
        )}</Each>
      </View>
    </View>
  );
}

type DigitalOptions = { showMs: boolean; showLabel: boolean; timezone: number | null };
function ClockForm(p: {
  id: DesktopWidget; clock: Accessor<ClockOptions>; update(options: Partial<ClockOptions>): void;
  digital: Accessor<DigitalOptions>; change(options: Partial<DigitalOptions>): void;
}) {
  const analog = p.id === "clock";
  const offset = () => analog ? p.clock().timezone : p.digital().timezone;
  const change = (timezone: number | null) => analog ? p.update({ timezone }) : p.change({ timezone });
  const zones = [0, 480, 540, ...Array.from({ length: 27 }, (_, i) => (i - 12) * 60),
    -570, -210, 210, 270, 330, 345, 390, 525, 570, 630, 765, 825];
  const expanded = signal(false);
  const zoneLabel = (n: number) => "UTC" + (n < 0 ? "-" : "+") + Math.floor(Math.abs(n) / 60) + ":" + String(Math.abs(n) % 60).padStart(2, "0");
  return (
    <View style={{ gap: 10 }}>
      <If when={analog} else={
        <View>
          <Switch label="显示毫秒" testID="widget-clock-ms" enabled={p.digital().showMs}
            onPress={() => p.change({ showMs: !p.digital().showMs })} />
          <Switch label="显示标签" testID="widget-clock-label" enabled={p.digital().showLabel}
            onPress={() => p.change({ showLabel: !p.digital().showLabel })} />
        </View>
      }>
        <Pick<ClockOptions["size"]> name="size" label="大小" value={p.clock().size} choose={size => p.update({ size })}
          items={[["small", "小"], ["medium", "中"], ["large", "大"]]} />
        <Pick name="thickness" label="指针宽度" value={p.clock().thickness} choose={thickness => p.update({ thickness })}
          items={[[0.1, "细"], [0.2, "普通"], [0.3, "粗"]]} />
        <Pick<ClockOptions["graduations"]> name="graduations" label="表盘刻度" value={p.clock().graduations}
          choose={graduations => p.update({ graduations })} items={[["none", "无"], ["dots", "点"], ["numbers", "阿拉伯数字"]]} />
        <Switch label="淡化表盘" enabled={p.clock().fadeGraduations} onPress={() => p.update({ fadeGraduations: !p.clock().fadeGraduations })} />
        <Pick<ClockOptions["sAnimation"]> name="sAnimation" label="秒针动效" value={p.clock().sAnimation}
          choose={sAnimation => p.update({ sAnimation })} items={[["none", "无"], ["elastic", "跳动"], ["easeOut", "平滑"]]} />
        <Switch label="24 小时制" enabled={p.clock().twentyFour} onPress={() => p.update({ twentyFour: !p.clock().twentyFour })} />
        <Pick<ClockOptions["label"]> name="label" label="标签" value={p.clock().label} choose={label => p.update({ label })}
          items={[["none", "无"], ["time", "时间"], ["tz", "时区"], ["timeAndTz", "时间和时区"]]} />
      </If>
      <If when={p.id !== "unixClock"}>
        <Button flat label={"时区   " + (offset() == null ? "自动" : zoneLabel(offset()!))}
          icon={expanded() ? "chevron-up" : "chevron-down"} onPress={() => expanded.update(v => !v)} />
        <If when={expanded()}>
          <Pick name="zone" label="时区" value={offset() ?? 9999} choose={v => { change(v === 9999 ? null : v); expanded.set(false); }}
            items={[[9999, "自动"], ...Array.from(new Set(zones)).map((n): [number, string] => [n, zoneLabel(n)])]} />
        </If>
      </If>
    </View>
  );
}

function Form(p: { app: AppModel; id: DesktopWidget; title: string; close(): void }) {
  const id = p.id;
  const initial = p.app.widgetOptions();
  const timeline = initial.timeline ?? { src: "home", height: 300 };
  const source = id === "rssTicker" ? initial.rssTicker : initial.rss;
  const clock = signal<ClockOptions>(initial.clock ?? clockDefaults);
  const digital = signal<DigitalOptions>({ showMs: true, showLabel: true, timezone: null,
    ...(id === "digitalClock" ? initial.digitalClock : initial.unixClock) });
  const header = signal(headerVisible(id, initial));
  const sound = signal(initial.jobQueue?.sound === true);
  const panel = signal(backgroundVisible(id, initial));
  const height = signal(String(id === "memo" ? initial.memo?.height ?? 100 : id === "timeline" ? timeline.height :
    id === "notifications" ? initial.notifications?.height ?? 300 :
    id === "slideshow" ? initial.slideshow?.height ?? 300 : initial.birthdayFollowings?.height ?? 300));
  const period = signal<BirthdayPeriod>(initial.birthdayFollowings?.period ?? "3day");
  const url = signal(source?.url ?? rssDefaults.url);
  const seconds = signal(String(source?.refreshIntervalSec ?? 60));
  const entries = signal(String(source?.maxEntries ?? 15));
  const duration = signal(String(initial.rssTicker?.duration ?? 70));
  const reverse = signal(initial.rssTicker?.reverse ?? false);
  const shuffle = signal(initial.rssTicker?.shuffle ?? true);
  const rss = id === "rss" || id === "rssTicker";
  function valid() {
    if (!rss) return true;
    const src = URL.parse(url().trim());
    return !!src && (src.protocol === "http:" || src.protocol === "https:") && !src.username && !src.password;
  }
  function save() {
    const next = { ...p.app.widgetOptions() };
    if (id === "clicker") next.clicker = { showHeader: header() };
    else if (headers.includes(id)) next.hiddenHeaders = changedList(next.hiddenHeaders ?? ["rssTicker"], id, !header());
    if (id === "jobQueue") next.jobQueue = { sound: sound() };
    if (backgrounds.includes(id)) next.transparent = changedList(next.transparent ?? ["onlineUsers"], id, !panel());
    if (id === "memo") next.memo = { height: Number(height()) };
    if (id === "notifications") next.notifications = { height: Number(height()), excludeTypes: next.notifications?.excludeTypes ?? [] };
    if (id === "slideshow") next.slideshow = { ...next.slideshow, height: Number(height()) };
    if (id === "birthdayFollowings") next.birthdayFollowings = { period: period(), height: Number(height()) };
    if (id === "timeline") next.timeline = { ...timeline, height: Number(height()) };
    if (id === "clock") next.clock = clock();
    if (id === "digitalClock") next.digitalClock = digital();
    if (id === "unixClock") next.unixClock = { showLabel: digital().showLabel, showMs: digital().showMs };
    const options = { url: url().trim(), maxEntries: Number(entries()), refreshIntervalSec: Number(seconds()) };
    if (id === "rss") next.rss = options;
    if (id === "rssTicker") next.rssTicker = { ...options, duration: Number(duration()), reverse: reverse(), shuffle: shuffle() };
    p.app.setWidgetOptions(widgetOptions(next));
    p.close();
  }
  return (
    <View style={{ padding: 8, gap: 6 }}>
      <Text style={type(14, colors().title, 700)}>{p.title}</Text>
      <Scroll scrollbar={scrollbar()} style={{ maxHeight: Math.max(130, Math.min(500, windowSize().height - 210)) }}
        contentStyle={{ gap: 8, paddingVertical: 6 }}>
        <If when={headers.includes(id)}><Switch label="显示标题" testID="widget-header" enabled={header()} onPress={() => header.update(v => !v)} /></If>
        <If when={backgrounds.includes(id)}><Switch label="使背景透明" testID="widget-transparent" enabled={!panel()} onPress={() => panel.update(v => !v)} /></If>
        <If when={id === "jobQueue"}><Switch label="播放音效" testID="widget-queue-sound" enabled={sound()} onPress={() => sound.update(v => !v)} /></If>
        <If when={id === "notifications" || id === "memo" || id === "timeline" || id === "slideshow" || id === "birthdayFollowings"}>
          <Field label="高度" name="height" text={height()} change={height.set} />
        </If>
        <If when={id === "birthdayFollowings"}>
          <Pick<BirthdayPeriod> name="period" label="期限" value={period()} choose={period.set}
            items={[["today", "今天"], ["3day", "3日"], ["week", "1 周"], ["month", "1个月"]]} />
        </If>
        <If when={id === "clock" || id === "digitalClock" || id === "unixClock"}>
          <ClockForm id={id} clock={clock} update={patch => clock.update(v => ({ ...v, ...patch }))}
            digital={digital} change={patch => digital.update(v => ({ ...v, ...patch }))} />
        </If>
        <If when={rss}>
          <Field name="url" label="RSS 订阅源网址" text={url()} change={url.set} />
          <Field name="interval" label="更新间隔（秒）" text={seconds()} change={seconds.set} />
          <Field name="entries" label="最大显示个数" text={entries()} change={entries.set} />
          <If when={id === "rssTicker"}>
            <Field name="duration" label="滚动速度（秒）" text={duration()} change={duration.set} />
            <Switch label="随机顺序" enabled={shuffle()} onPress={() => shuffle.update(v => !v)} />
            <Switch label="反方向滚动" enabled={reverse()} onPress={() => reverse.update(v => !v)} />
          </If>
        </If>
      </Scroll>
      <View style={[row, { gap: 8, justifyContent: "flex-end" }]}>
        <Button label="取消" flat onPress={p.close} />
        <Button label="保存" testID="widget-save" primary disabled={!valid()} onPress={save} />
      </View>
    </View>
  );
}

export function Configure(p: { app: AppModel; id: DesktopWidget; title: string; small?: boolean }) {
  return (
    <Popup width={Math.min(322, windowSize().width - 40)} trigger={toggle => (
      <Tool icon="settings" label={p.title + "设置"} testID={(p.small ? "widget-config-" : "widget-settings-") + p.id}
        size={p.small ? 25 : 30} glyph={16} onPress={toggle} />
    )}>
      {close => <Form app={p.app} id={p.id} title={p.title} close={close} />}
    </Popup>
  );
}
