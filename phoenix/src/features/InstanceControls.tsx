// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, Clipboard, Scroll, signal, Text, View, type JSX } from "nsh";
import type { AppModel } from "../app/model";
import { CampError } from "../camp/errors";
import { Empty, FadeIn, Icon, Loading, Tool, type IconName } from "../ui/control";
import { colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";

export function problem(error: unknown) {
  if (error instanceof CampError && error.code === "NO_SUCH_ROLE") return "角色不存在";
  return error instanceof Error ? error.message : "加载失败";
}
export function copy(app: AppModel, value: string) {
  void Clipboard.writeText(value).then(result => {
    if (result === "written") app.inform("已复制到剪贴板");
  }).catch(e => app.inform(problem(e)));
}

export function Reader(p: { id: string; width?: number; children?: JSX.Element }) {
  return (
    <Scroll testID={p.id} style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
      contentStyle={{ gap: 16, paddingVertical: 24, paddingHorizontal: Math.max(16, (contentWidth() - (p.width ?? 800)) / 2) }}>
      {p.children}
    </Scroll>
  );
}

export function Load<T extends object>(p: { read(): Promise<T>; children(data: T): JSX.Element }) {
  const result = signal<T>();
  const error = signal("");
  let disposed = false;
  cleanup(() => { disposed = true; });
  async function request() {
    error.set("");
    try {
      const data = await p.read();
      if (!disposed) result.set(data);
    } catch (e) {
      if (!disposed) error.set(problem(e));
    }
  }
  void request();
  return (
    <If when={!error()} else={<Empty icon="cloud-off" label={error()} onPress={request} action="重试" />}>
      <If when={result()} else={<Loading />}>{value => p.children(value())}</If>
    </If>
  );
}

export function Fold(p: { id: string; label: string; icon?: IconName; closed?: boolean; children?: JSX.Element }) {
  const open = signal(!p.closed);
  return (
    <View style={{ gap: 8 }}>
      <View testID={p.id} role="button" accessibilityLabel={p.label} accessibilityState={{ expanded: open() }}
        onPress={() => open.set(!open())} style={[row, fade(), { gap: 8, borderRadius: 8, minHeight: 40,
          cursor: "pointer", paddingHorizontal: 10 }]} hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
        <If when={p.icon}><Icon name={p.icon!} /></If>
        <Text style={[type(15, colors().title, 700), { flex: 1 }]}>{p.label}</Text>
        <Icon name={open() ? "chevron-up" : "chevron-down"} />
      </View>
      <If when={open()}><FadeIn style={{ gap: 12 }}>{p.children}</FadeIn></If>
    </View>
  );
}

export function KeyValue(p: { app: AppModel; label: string; text?: string | null; link?: boolean; copyAs?: string; testID?: string }) {
  return (
    <View style={[row, { gap: 8 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={type(13, colors().navText)}>{p.label}</Text>
        <If when={p.link && !!p.text} else={<Text style={type(14)}>{p.text || "(无)"}</Text>}>
          <View role="link" accessibilityLabel={p.text!} style={{ cursor: "pointer" }} testID={p.testID}
            onPress={() => p.app.openExternal(p.text!)} focusVisibleStyle={focus()}>
            <Text style={type(14, colors().link)}>{p.text}</Text>
          </View>
        </If>
      </View>
      <If when={p.copyAs}>
        <Tool icon="copy" label="复制" testID={p.testID && p.testID + "-copy"} onPress={() => copy(p.app, p.copyAs!)} />
      </If>
    </View>
  );
}

export function Link(p: { app: AppModel; label: string; testID?: string; to: string; external?: boolean; icon?: IconName }) {
  return (
    <View role="link" testID={p.testID} accessibilityLabel={p.label}
      onPress={() => p.external ? p.app.openExternal(p.to) : p.app.openPage(p.to)}
      style={[row, fade(), sheet(), { cursor: "pointer", gap: 12, minHeight: 54, paddingHorizontal: 16, paddingVertical: 10 }]}
      focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().buttonHover }} activeStyle={{ scale: 0.98 }}>
      <If when={p.icon}><Icon name={p.icon!} /></If>
      <Text style={[type(14), { flex: 1 }]}>{p.label}</Text>
      <Icon name={p.external ? "external-link" : "chevron-right"} color={colors().navText} size={16} />
    </View>
  );
}
