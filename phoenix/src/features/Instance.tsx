// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Text, View } from "nsh";
import type { AppModel } from "../app/model";
import { Empty, Icon, type IconName } from "../ui/control";
import { center, colors, contentWidth, fade, focus, row, type } from "../ui/theme";
import { AboutCamp, AboutMisskey } from "./InstanceAbout";
import { Advertisements, Invitations, RolePage } from "./InstanceCommunity";
import { Charts } from "./InstanceCharts";
import { AboutEmoji, Contact, Overview } from "./InstanceInformation";

const pages = new Map([
  ["/about", "服务器信息"], ["/about#overview", "服务器信息"],
  ["/about#emojis", "服务器信息"], ["/about#charts", "服务器信息"],
  ["/about-camp", "关于营地"], ["/about-camp/misskey", "关于 Misskey"],
  ["/about-misskey", "关于 Misskey"], ["/ads", "广告"], ["/contact", "联系我们"], ["/invite", "邀请"],
]);
const rolePath = /^\/roles\/([A-Za-z0-9_-]{1,128})$/;
const tabs: [string, string, IconName][] = [
  ["overview", "概览", "info-circle"], ["emojis", "自定义表情符号", "mood-happy"], ["charts", "图表", "chart-line"],
];

export function instanceTitle(path: string): string | undefined {
  return rolePath.test(path) ? "角色" : pages.get(path);
}

export function Instance(p: { app: AppModel; path: string }) {
  const role = rolePath.exec(p.path);
  if (role) return <RolePage app={p.app} id={role[1]} />;
  if (!pages.has(p.path)) return <Empty label="未找到" icon="alert-circle" />;
  if (p.path === "/about-camp") return <AboutCamp app={p.app} />;
  if (p.path === "/about-misskey" || p.path === "/about-camp/misskey") return <AboutMisskey app={p.app} />;
  if (p.path === "/ads") return <Advertisements app={p.app} />;
  if (p.path === "/contact") return <Contact app={p.app} />;
  if (p.path === "/invite") return <Invitations app={p.app} />;
  const tab = p.path.split("#")[1] || "overview";
  return (
    <View style={{ flex: 1 }}>
      <View style={[row, { backgroundColor: colors().panel, borderBottomWidth: 1, borderBottomColor: colors().divider }]}>
        <Each of={tabs} key={item => item[0]}>
          {item => {
            const selected = () => item()[0] === tab;
            const color = () => selected() ? colors().accent : colors().navText;
            return (
              <View role="button" testID={"about-tab-" + item()[0]} accessibilityLabel={item()[1]}
                accessibilityState={{ selected: selected() }} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
                style={[center, row, fade(), { height: 46, flex: item()[0] === "emojis" ? 1.4 : 1, gap: 6, cursor: "pointer" }]}
                onPress={() => { if (!selected()) p.app.openPage("/about#" + item()[0]); }}>
                <If when={contentWidth() >= 460}><Icon name={item()[2]} color={color()} size={16} /></If>
                <Text style={type(contentWidth() < 460 ? 12 : 14, color(), selected() ? 700 : 500)}>{item()[1]}</Text>
                <If when={selected()}>
                  <View style={{ position: "absolute", bottom: 0, width: 36, height: 3, borderRadius: 2, backgroundColor: colors().accent }} />
                </If>
              </View>
            );
          }}
        </Each>
      </View>
      <If when={tab === "overview"}><Overview app={p.app} /></If>
      <If when={tab === "emojis"}><AboutEmoji app={p.app} /></If>
      <If when={tab === "charts"}><Charts app={p.app} /></If>
    </View>
  );
}
