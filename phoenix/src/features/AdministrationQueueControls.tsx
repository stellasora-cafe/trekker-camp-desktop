// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only


import { Text, View } from "nsh";
import { Icon, type IconName } from "../ui/control";
import { colors, fade, focus, row, type } from "../ui/theme";

export type Tab<K extends string> = { id: K; title: string; icon?: IconName };

export function QueueTabs<K extends string>(p: {
  id: string; tabs: Tab<K>[]; current: K; select(key: K): void;
}) {
  return <View style={[row, { flexWrap: "wrap", columnGap: 6 }]}>
    <Each of={p.tabs} key={tab => tab.id}>{tab => {
      const active = () => tab().id === p.current;
      const fg = () => active() ? colors().accent : colors().navText;
      return <View testID={p.id + "-" + tab().id} role="button" accessibilityLabel={tab().title}
        accessibilityState={{ selected: active() }} focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().highlight }}
        onPress={() => { if (!active()) p.select(tab().id); }}
        style={[row, fade(), { cursor: "pointer", height: 42, paddingHorizontal: 9, gap: 6 }]}>
        <If when={tab().icon}><Icon name={tab().icon!} size={15} color={fg()} /></If>
        <Text style={type(13, fg(), active() ? 700 : 500)}>{tab().title}</Text>
        <If when={active()}>
          <View style={{ position: "absolute", left: 8, right: 8, height: 3, bottom: 0, backgroundColor: colors().accent, borderRadius: 2 }} />
        </If>
      </View>;
    }}</Each>
  </View>;
}

export function Field(p: { label: string; value: string | number; width?: number; error?: boolean }) {
  return <View style={{ flexBasis: p.width ?? 200, flexGrow: 1, flexShrink: 1 }}>
    <Text style={type(12, colors().navText)}>{p.label}</Text>
    <View selectable style={[row, { gap: 5 }]}>
      <If when={p.error}><Icon name="alert-triangle" color={colors().error} size={15} /></If>
      <Text style={[type(14, colors().title, 500), { flex: 1 }]}>{String(p.value)}</Text>
    </View>
  </View>;
}

export function Hour(p: { time: number; previous?: number }) {
  function label(timestamp: number) {
    const date = new Date(timestamp);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("/") + " " +
      String(date.getHours()).padStart(2, "0") + ":00:00";
  }
  return <If when={p.previous != null && label(p.previous) !== label(p.time)}>
    <View style={[row, { gap: 8 }]}>
      <Dot />
      <Icon name="chevron-up" size={14} color={colors().navText} />
      <Text style={[type(12, colors().navText), { marginVertical: 6 }]}>{label(p.previous!)}</Text>
    </View>
  </If>;
}

export function Dot() {
  return <View style={{ width: 16, alignItems: "center", justifyContent: "center", alignSelf: "stretch" }}>
    <View style={{ position: "absolute", width: 2, top: 0, bottom: 0, backgroundColor: colors().divider }} />
    <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors().navText }} />
  </View>;
}
