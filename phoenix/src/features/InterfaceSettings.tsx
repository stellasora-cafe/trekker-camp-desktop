// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { createAnimatedValue, Scroll, signal, Text, View, windowSize } from "nsh";
import { Button, Icon, MenuAction, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { colors, contentWidth, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { defaultMenu, navigationKeys, navItem, type MenuKey } from "../app/interface";
import type { AppModel } from "../app/model";
import { DeckSettings } from "./DeckSettings";
import { ThemeInstall, ThemeManage, ThemeSettings } from "./ThemeSettings";
import { PreferenceProfiles } from "./PreferenceProfiles";
import { Choice, Folder } from "./AccountSettingsControls";
import type { InterfaceSettings as InterfacePreferences } from "../app/interface";
import { EmojiPalette } from "./EmojiPalette";
import { SoundSettings } from "./SoundSettings";
import { StatusbarSettings } from "./StatusbarSettings";

const paths = {
  "/settings/theme/install": "安装主题", "/settings/theme/manage": "主题管理",
  "/settings/profiles": "管理配置文件",
  "/settings/emoji-palette": "表情符号选择器", "/settings/sounds": "提示音", "/settings/statusbar": "状态栏",
  "/settings/navbar": "导航栏", "/settings/theme": "主题", "/settings/preferences": "偏好设置", "/settings/deck": "Deck",
};

export function interfaceTitle(path: string) {
  return Object.hasOwn(paths, path) ? paths[path as keyof typeof paths] : undefined;
}

const choices: MenuKey[] = [...navigationKeys, "-"];
const label = (key: MenuKey) => key === "-" ? "分割线" : navItem(key).label;
const height = 40;

function NavbarSettings(p: { app: AppModel }) {
  const app = p.app;
  let last = 0;
  const create = (key: MenuKey) => ({ key, id: ++last });
  const items = signal(app.ui().menu.map(create));
  function move(from: number, delta: number) {
    const to = Math.min(items().length - 1, Math.max(0, from + Math.round(delta / height)));
    if (to === from) return;
    const order = [...items()];
    order.splice(to, 0, ...order.splice(from, 1));
    items.set(order);
  }
  function save() {
    app.setUi({ menu: items().map(item => item.key) });
    void app.withDialog(Promise.resolve());
  }
  return (
    <View style={{ gap: 16 }}>
      <View style={sheet()}>
        <Each of={items()} key={item => item.id}>
          {(item, index) => {
            const offset = createAnimatedValue(0);
            const dragging = signal(false);
            const key = item().key;
            return (
              <View style={[row, { gap: 8, height, paddingHorizontal: 8, translate: [0, offset], zIndex: dragging() ? 2 : 0,
                backgroundColor: dragging() ? colors().highlight : "transparent" }]}>
                <View testID={"navbar-drag-" + key} pan={{ y: offset }} onPanStart={() => dragging.set(true)}
                  onPanEnd={e => { offset.set(0); dragging.set(false); if (!e.cancelled) move(index(), e.translation.y); }}
                  style={{ padding: 8, cursor: "move" }}>
                  <Icon name="menu" size={16} color={colors().navText} />
                </View>
                <View style={{ width: 32, alignItems: "center" }}>
                  <If when={key !== "-"}><Icon name={key === "-" ? "minus" : navItem(key).icon} size={16} /></If>
                </View>
                <Text style={[type(14, colors().navText), { flex: 1 }]}>{label(key)}</Text>
                <Tool icon="x" label="删除" testID={"navbar-remove-" + key} onPress={() =>
                  items.update(rows => rows.filter(row => row.id !== item().id))} />
              </View>
            );
          }}
        </Each>
      </View>
      <View style={[row, { flexWrap: "wrap", gap: 8 }]}>
        <Popup trigger={toggle => <Button icon="plus" label="添加项目" testID="navbar-add" onPress={toggle} />}>
          {close => (
            <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: Math.min(400, windowSize().height / 2) }}>
              <Each of={choices.filter(key => key === "-" || !items().some(item => item.key === key))} key={key => key}>
                {key => <MenuAction label={label(key())} testID={"navbar-add-" + key()} onPress={() => {
                  items.update(rows => [...rows, create(key())]);
                  close();
                }} />}
              </Each>
            </Scroll>
          )}
        </Popup>
        <Button icon="reload" danger label="默认" testID="navbar-reset" onPress={() => items.set(defaultMenu.map(create))} />
        <Button icon="device-floppy" primary label="保存" testID="navbar-save" onPress={save} />
      </View>
      <Text style={type()}>显示</Text>
      <View style={[row, { gap: 12 }]}>
        <Each of={["sideFull", "sideIcon"] as const} key={item => item}>
          {item => (
            <View role="button" testID={"navbar-" + item()} onPress={() => app.setUi({ menuDisplay: item() })}
              focusVisibleStyle={focus()} style={[row, { gap: 6, cursor: "pointer", paddingVertical: 8 }]}>
              <Icon name={app.ui().menuDisplay === item() ? "circle-check" : "circle"}
                color={app.ui().menuDisplay === item() ? colors().accent : colors().fg} />
              <Text style={type()}>{item() === "sideFull" ? "横向" : "横向（图标）"}</Text>
            </View>
          )}
        </Each>
      </View>
      <Switch label="在导航栏中显示副按钮" testID="navbar-sub-buttons" enabled={app.ui().showNavbarSubButtons}
        onPress={() => app.setUi({ showNavbarSubButtons: !app.ui().showNavbarSubButtons })} />
    </View>
  );
}

type Toggle = { [K in keyof InterfacePreferences]: InterfacePreferences[K] extends boolean ? K : never }[keyof InterfacePreferences];

function Preferences(p: { app: AppModel }) {
  const app = p.app;
  const ui = app.ui;
  const toggle = (key: Toggle, label: string, note?: string) => (
    <Switch label={label} testID={"preferences-" + key} note={note} enabled={ui()[key]}
      onPress={() => app.setUi({ [key]: !ui()[key] })} />
  );
  const perf = "关闭该选项可以提高性能。";
  return (
    <View style={{ gap: 12 }}>
      <Folder id="prefs-general" icon="settings" label="常规设置">{() => <View>
        {toggle("infiniteScroll", "自动加载更多内容")}
        {toggle("highlightSensitiveMedia", "高亮显示敏感媒体")}
        {toggle("confirmWhenRevealingSensitiveMedia", "显示敏感内容前需要确认")}
      </View>}</Folder>
      <Folder id="prefs-timeline" icon="home" label="时间线和帖子">{() => <View style={{ gap: 8 }}>
        {toggle("showFixedPostForm", "在时间线顶部显示发帖框")}
        {toggle("showReactionsCount", "显示帖子的回应数")}
        {toggle("confirmOnReact", "发送回应前需要确认")}
        {toggle("loadRawImages", "添加附件图像的缩略图时使用原始图像质量")}
        <Choice id="preferences-nsfw" label="显示敏感媒体" value={ui().nsfw}
          options={{ respect: "隐藏敏感媒体", ignore: "显示敏感媒体", force: "隐藏所有媒体" }}
          change={v => app.setUi({ nsfw: v as InterfacePreferences["nsfw"] })} />
        <Choice id="preferences-single" label="仅一张图片的媒体列表高度" value={ui().mediaListWithOneImageAppearance}
          options={{ expand: "默认", "16_9": "上限为 16:9", "1_1": "上限为 1:1", "2_3": "上限为 2:3" }}
          change={v => app.setUi({ mediaListWithOneImageAppearance: v as InterfacePreferences["mediaListWithOneImageAppearance"] })} />
      </View>}</Folder>
      <Folder id="prefs-post" icon="pencil" label="发帖窗口">{() => <View style={{ gap: 8 }}>
        {toggle("keepCw", "始终开启内容警告")}
        {toggle("rememberNoteVisibility", "保存上次设置的可见性")}
        <If when={!ui().rememberNoteVisibility}>
          <Choice id="preferences-default-visibility" label="默认可见范围" value={ui().defaultNoteVisibility}
            options={{ public: "公开", home: "不在首页展示", followers: "仅关注者", specified: "指定魔王" }}
            change={v => app.setUi({ defaultNoteVisibility: v as InterfacePreferences["defaultNoteVisibility"] })} />
        </If>
      </View>}</Folder>
      <Folder id="prefs-notifications" icon="bell" label="通知">{() => <View>
        {toggle("useGroupedNotifications", "分组显示通知")}
      </View>}</Folder>
      <If when={app.account()?.policies?.chatAvailability !== "unavailable"}>
        <Folder id="prefs-chat" icon="messages" label="心链">{() => <View>
          {toggle("chatShowSenderName", "显示发送者的名字")}
          {toggle("chatSendOnEnter", "回车键发送")}
        </View>}</Folder>
      </If>
      <Folder id="prefs-accessibility" icon="accessible" label="辅助功能">{() => <View>
        {toggle("animatedMfm", "启用 MFM 动画")}
      </View>}</Folder>
      <Folder id="prefs-performance" icon="bolt" label="性能">{() => <View>
        {toggle("animation", "UI 动效", perf)}
        {toggle("useBlurEffect", "在 UI 上使用模糊效果", perf)}
      </View>}</Folder>
      <Folder id="prefs-other" icon="dots" label="其他">{() => <View>
        {toggle("imageNewTab", "在新标签页中打开图片")}
      </View>}</Folder>
      <View style={[sheet(), { padding: 8 }]}>
        <MenuAction icon="list" label="导航栏" testID="settings-navbar" onPress={() => app.openPage("/settings/navbar")} />
        <MenuAction icon="list" label="状态栏" testID="settings-statusbar" onPress={() => app.openPage("/settings/statusbar")} />
        <MenuAction icon="layout-columns" label="Deck" testID="settings-deck" onPress={() => app.openPage("/settings/deck")} />
        <MenuAction icon="code" label="自定义 CSS" testID="settings-custom-css" onPress={() => app.openPage("/settings/custom-css")} />
      </View>
    </View>
  );
}

export function InterfaceSettings(p: { app: AppModel; path: string }) {
  return (
    <Scroll testID="interface-settings" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
      contentStyle={{ paddingHorizontal: Math.max(20, (contentWidth() - 700) / 2), paddingVertical: 24 }}>
      <If when={p.path === "/settings/profiles"}><PreferenceProfiles app={p.app} /></If>
      <If when={p.path === "/settings/emoji-palette"}><EmojiPalette app={p.app} /></If>
      <If when={p.path === "/settings/sounds"}><SoundSettings app={p.app} /></If>
      <If when={p.path === "/settings/statusbar"}><StatusbarSettings app={p.app} /></If>
      <If when={p.path === "/settings/deck"}><DeckSettings app={p.app} /></If>
      <If when={p.path === "/settings/theme/install"}><ThemeInstall app={p.app} /></If>
      <If when={p.path === "/settings/theme/manage"}><ThemeManage app={p.app} /></If>
      <If when={p.path === "/settings/theme"}><ThemeSettings app={p.app} /></If>
      <If when={p.path === "/settings/navbar"}><NavbarSettings app={p.app} /></If>
      <If when={p.path === "/settings/preferences"}><Preferences app={p.app} /></If>
    </Scroll>
  );
}
