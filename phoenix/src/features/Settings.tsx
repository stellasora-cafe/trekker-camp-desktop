// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { computed, effect, keymap, Scroll, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import type { AppModel } from "../app/model";
import { Button, FadeIn, Icon, MenuAction, Switch, type IconName } from "../ui/control";
import { center, colors, ColumnWidth, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { AccountSettings, settingsTitle } from "./AccountSettings";
import { InterfaceSettings, interfaceTitle } from "./InterfaceSettings";
import { PreferenceProfileMenu } from "./PreferenceProfiles";

export { Settings as default, settingsTitle, interfaceTitle };

type Item = readonly [path: string, label: string, icon: IconName, keywords: string];
const groups: readonly (readonly Item[])[] = [
  [
    ["profile", "个人资料", "user", "头像 横幅 魔王昵称 生日 位置"], ["privacy", "隐私", "lock-open", "关注 私密"],
    ["notifications", "通知", "bell", "提醒 接收"], ["phone", "手机号", "device-mobile", "验证"],
    ["email", "邮箱", "mail", "验证 邮件"], ["security", "安全", "lock", "密码 双因素"],
    ["devices", "登录设备", "devices", "会话 设备"],
  ],
  [
    ["preferences", "偏好设置", "adjustments", "行为 UI 动效 关闭按钮 模糊 回复 媒体 辅助功能 性能 心链 表情回应"],
    ["theme", "主题", "palette", "深色 浅色 明暗"], ["emoji-palette", "表情符号选择器", "mood-happy", "托盘 palette"],
    ["sounds", "提示音", "music", "声音 音量 静音"], ["plugin", "插件", "plug", "AiScript"],
  ],
  [
    ["drive", "网盘", "cloud", "上传 容量"], ["mute-block", "隐藏和屏蔽", "ban", "屏蔽词 隐藏名单 表情符号"],
    ["connect", "连接服务", "link", "授权 应用 webhook"], ["account-data", "账户数据", "package", "导入 导出"],
    ["other", "其他", "dots", "角色 注册表 账户ID"],
  ],
];
const nested: readonly Item[] = [
  ["navbar", "导航栏", "list", "侧边栏 菜单"], ["statusbar", "状态栏", "list", "RSS"],
  ["deck", "Deck", "layout-columns", "多列"], ["custom-css", "自定义 CSS", "code", ""],
  ["avatar-decoration", "头像挂件", "sparkles", ""], ["theme/manage", "主题管理", "palette", "管理主题"],
  ["theme/install", "安装主题", "download", ""], ["profiles", "管理配置文件", "settings-cog", "备份"],
  ["drive/cleaner", "网盘清理", "trash", "文件"], ["apps", "已授权的应用", "link", "权限"],
  ["accounts", "账户", "users", "accounts"],
];

function SettingsDirectory(p: { app: AppModel; width: number; grid: boolean; active: string }) {
  const app = p.app;
  const query = signal("");
  const composing = signal(false);
  const focused = signal(false);
  const cursor = signal(-1);
  const available = (item: Item) => item[0] !== "phone" || app.site().enablePhoneVerification;
  const items = computed(() => groups.map(group => group.filter(available)));
  const search = computed(() => query().trim().toLowerCase());
  const results = computed(() => search() ? [...items().flat(), ...nested].filter(item =>
    search().split(/\s+/).every(term => item.join(" ").toLowerCase().includes(term))) : []);
  const navigate = (item: Item) => app.openPage("/settings/" + item[0]);
  const columns = () => Math.max(1, Math.floor((p.width - 16) / 86));
  function move(step: number) {
    if (!focused() || composing() || !results().length) return;
    cursor.update(i => i < 0 ? (step === 1 ? 0 : results().length - 1) : (i + results().length + step) % results().length);
  }
  effect(() => {
    if (!focused() || composing() || !results().length) return;
    const down = keymap.bind("down", () => move(1), { when: "always", repeat: true });
    const up = keymap.bind("up", () => move(-1), { when: "always", repeat: true });
    return () => { down(); up(); };
  });
  function result(item: Item, selected: () => boolean) {
    return <View role="link" accessibilityLabel={item[1]} testID={"settings-" + item[0]} onPress={() => navigate(item)}
      style={[row, fade(), { paddingLeft: 8, paddingRight: 16, paddingVertical: 9, gap: 2, cursor: "pointer",
        borderRadius: 9, backgroundColor: selected() ? colors().tinted : "transparent" }]}
      hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
      <View style={[center, { width: 32, opacity: 0.8 }]}>
        <Icon name={item[2]} size={15} color={selected() ? colors().accent : colors().fg} />
      </View>
      <Text style={[type(13, selected() ? colors().accent : colors().fg), { flexShrink: 1 }]}>{item[1]}</Text>
    </View>;
  }
  return (
    <View style={{ gap: 16 }}>
      <View style={[row, sheet(), { height: 40, paddingHorizontal: 12, gap: 8 }]}>
        <Icon name="search" color={colors().navText} />
        <Input testID="settings-search" accessibilityLabel="搜索" placeholder="搜索" value={query()}
          onFocus={() => focused.set(true)} onBlur={() => focused.set(false)}
          onCompositionChange={e => composing.set(e.composing)} onChange={e => { query.set(e.value); cursor.set(-1); }}
          onSubmit={() => { if (!composing() && results().length) navigate(results()[Math.max(0, cursor())]); }}
          style={{ ...type(), flex: 1, height: 38, backgroundColor: "transparent" }} />
      </View>
      <If when={search()} else={
        <View>
          <Each of={items()} key={group => group[0][0]}>
            {(group, index) => (
              <View style={{ borderTopColor: colors().divider, borderTopWidth: index() ? 0.5 : 0,
                paddingTop: index() ? 16 : 0, marginTop: index() ? 16 : 0 }}>
                <If when={p.grid} else={
                  <Each of={group()} key={item => item[0]}>
                    {item => result(item(), () => p.active === "/settings/" + item()[0])}
                  </Each>
                }>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, paddingHorizontal: 16 }}>
                    <Each of={group()} key={item => item[0]}>
                      {item => <View testID={"settings-" + item()[0]} accessibilityLabel={item()[1]} role="link"
                        onPress={() => navigate(item())} focusVisibleStyle={focus()} activeStyle={{ scale: 0.96 }}
                        style={{ width: Math.floor((p.width - 32 - (columns() - 1) * 16) / columns()), alignItems: "center", gap: 6, cursor: "pointer" }}>
                        <View style={[sheet(), center, fade(), { width: 60, height: 60, borderRadius: 30 }]}
                          hoverStyle={{ backgroundColor: colors().tinted }}>
                          <Icon name={item()[2]} size={21} />
                        </View>
                        <Text style={[type(11.2), { textAlign: "center" }]}>{item()[1]}</Text>
                      </View>}
                    </Each>
                  </View>
                </If>
              </View>
            )}
          </Each>
          <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 0.5, borderTopColor: colors().divider }}>
            <PreferenceProfileMenu app={app} />
            <MenuAction icon="trash" label="清除缓存" testID="settings-cache" onPress={() => app.reload(true)} />
            <MenuAction icon="power" label="登出" testID="logout" danger onPress={app.logout} />
          </View>
          <DesktopOptions app={app} />
        </View>
      }>
        <View><Each of={results()} key={item => item[0]}>
          {(item, i) => result(item(), () => i() === cursor())}
        </Each></View>
      </If>
    </View>
  );
}

function UpdateAction(p: { app: AppModel }) {
  const update = p.app.update;
  const ready = () => update().stage === "ready";
  const canApply = () => ready() || update().stage === "available";
  const busy = () => update().stage === "checking" || update().stage === "downloading";
  return (
    <If when={canApply()} else={
      <Button icon="refresh" label="检查前端更新" testID="check-update" busy={busy()} onPress={p.app.checkUpdate} />
    }>
      <Button primary label={ready() ? "重启并应用" : "下载更新"} icon={ready() ? "refresh" : "cloud-download"}
        testID="apply-update" disabled={p.app.uploading() || p.app.sending()} onPress={p.app.applyUpdate} />
    </If>
  );
}

function DesktopOptions(p: { app: AppModel }) {
  const app = p.app;
  const update = app.update;
  return (
    <View style={{ gap: 10, borderTopColor: colors().divider, borderTopWidth: 0.5, paddingTop: 16, marginTop: 16 }}>
      <Switch label="关闭窗口时最小化到托盘" testID="close-to-tray" enabled={app.closeToTray()}
        onPress={() => app.setCloseToTray(!app.closeToTray())} />
      <Switch label="桌面通知" testID="notifications-enabled" enabled={app.notificationsEnabled()}
        onPress={() => app.setNotifications(!app.notificationsEnabled())} />
      <If when={!app.persistent()}>
        <Text style={type(12, colors().warning)}>当前设备仅在本次运行保留登录和草稿</Text>
      </If>
      <Text accessibilityLiveRegion="polite" style={type(12, update().stage === "error" ? colors().error : colors().navText)}>
        {update().stage === "idle" ? "旅人营地 Phoenix  " + app.version() : update().message}
      </Text>
      <UpdateAction app={app} />
      <If when={update().stage === "downloading" && update().progress != null}>
        <View style={{ height: 4, backgroundColor: colors().button, borderRadius: 2 }}>
          <View style={{ width: ((update().progress ?? 0) * 100 + "%") as `${number}%`, height: 4,
            backgroundColor: colors().accent, borderRadius: 2 }} />
        </View>
      </If>
      <MenuAction icon="power" label="退出应用" danger testID="quit" onPress={app.quit} />
    </View>
  );
}

export function Settings(p: { app: AppModel; path?: string }) {
  const app = p.app;
  const measured = signal(contentWidth());
  const available = () => Math.min(900, measured() - (measured() < 640 ? 40 : 64));
  const wide = () => available() >= 600;
  const sidebar = () => wide() ? Math.round(available() * 0.34) - 32 : available();
  const main = () => wide() ? available() - sidebar() - 32 : available();
  const path = p.path ?? "/settings/profile";
  return (
    <View style={{ flex: 1, alignItems: "center" }} onLayout={e => { if (e.bounds.size.width) measured.set(e.bounds.size.width); }}>
      <View style={{ flex: 1, width: available(), flexDirection: "row", gap: 32 }}>
        <If when={wide() || !p.path}>
          <Scroll testID="settings" smoothWheel scrollbar={scrollbar()} style={{ width: sidebar(), flexShrink: 0 }}
            contentStyle={{ paddingVertical: 24 }}>
            <FadeIn><SettingsDirectory app={app} width={sidebar()} grid={!wide()} active={path} /></FadeIn>
          </Scroll>
        </If>
        <If when={wide() || !!p.path}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <ColumnWidth.Provider value={main}>
              <If when={interfaceTitle(path)} else={<AccountSettings app={app} path={path} />}>
                <InterfaceSettings app={app} path={path} />
              </If>
            </ColumnWidth.Provider>
          </View>
        </If>
      </View>
    </View>
  );
}
