// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, keymap, Scroll, signal, Text, View, windowSize, type ViewRef } from "nsh";
import type { AppModel } from "../app/model";
import { Icon, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { colors, focus, row, scrollbar, type } from "../ui/theme";

export const notificationLabels: Record<string, string> = {
  note: "魔王的新帖子", follow: "关注中", mention: "提及", reply: "回复", renote: "转贴",
  quote: "引用", reaction: "回应", pollEnded: "问卷调查结束", scheduledNotePosted: "定时发送成功",
  scheduledNotePostFailed: "定时发送失败", receiveFollowRequest: "收到关注请求",
  followRequestAccepted: "关注请求已通过", app: "关联应用的通知", roleAssigned: "授予的角色",
  chatRoomInvitationReceived: "您已被邀请加入群聊", achievementEarned: "达成的成就",
  exportCompleted: "已完成导出", test: "测试通知", login: "登录", createToken: "创建访问令牌",
};
export const notificationTypes = Object.keys(notificationLabels);

function FilterMenu(p: { app: AppModel; close(): void }) {
  const selected = p.app.notificationFilter();
  const items = selected ? ["", ...notificationTypes] : notificationTypes;
  const refs: ViewRef[] = [];
  const hovered = signal(-1);
  let index = -1;
  let menu: ViewRef;
  let mounted = false;
  function move(delta: number) {
    index = index < 0 ? (delta < 0 ? items.length - 1 : 0) : (index + delta + items.length) % items.length;
    refs[index]?.focus();
    refs[index]?.reveal();
  }
  function choose(id: string) {
    if (id !== selected) p.app.setNotificationFilter(id);
    p.close();
  }
  cleanup(keymap.bind("up", () => move(-1), { when: "notEditing", repeat: true }));
  cleanup(keymap.bind("down", () => move(1), { when: "notEditing", repeat: true }));
  cleanup(keymap.bind("enter", () => { if (index >= 0) choose(items[index]); }, { when: "notEditing" }));
  return <Scroll smoothWheel scrollbar={scrollbar()} style={{ maxHeight: Math.min(items.length * 30 + (selected ? 13 : 4), windowSize().height - 96) }}>
    <View ref={view => { menu = view; }} role="menu" accessibilityLabel="筛选" focusable
      onLayout={() => { if (!mounted && index === -1) menu.focus(); mounted = true; }} style={{ padding: 2 }}>
      <Each of={items} key={id => id}>{(id, position) =>
        <View>
          <View ref={ref => { refs[position()] = ref; }} role="menuitem" testID={id() ? "inbox-type-" + id() : "inbox-clear"}
            accessibilityLabel={id() ? notificationLabels[id()] : "清除"} onFocus={() => { index = position(); }}
            onMouseEnter={() => hovered.set(position())} onMouseLeave={() => hovered.set(-1)} onPress={() => choose(id())}
            focusVisibleStyle={focus()} style={[row, { height: 30, paddingHorizontal: 8, gap: 8, borderRadius: 6, cursor: "pointer",
              backgroundColor: selected === id() ? colors().accent : hovered() === position() ? colors().tinted : "transparent" }]}>
            <If when={!id()}><Icon name="x" size={14} color={hovered() === position() ? colors().accent : colors().fg} /></If>
            <Text style={[type(13, selected === id() ? colors().onAccent : hovered() === position() ? colors().accent : colors().fg),
              { lineHeight: 20, numberOfLines: 1 }]}>{id() ? notificationLabels[id()] : "清除"}</Text>
          </View>
          <If when={!id()}><View style={{ height: 1, backgroundColor: colors().divider, marginVertical: 4 }} /></If>
        </View>
      }</Each>
    </View>
  </Scroll>;
}

export function NotificationFilter(p: { app: AppModel }) {
  return <Popup width={200} trigger={toggle => <Tool icon="filter" label="筛选" testID="inbox-filter"
    color={p.app.notificationFilter() ? colors().accent : colors().title} onPress={toggle} />}>
    {close => <FilterMenu app={p.app} close={close} />}
  </Popup>;
}
