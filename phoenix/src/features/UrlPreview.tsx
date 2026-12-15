// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { effect, signal, Text, View } from "nsh";
import type { AppModel } from "../app/model";
import type { LinkPreview } from "../camp";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive, mediaHidden } from "../ui/media";
import { asset, colors, focus, row, type } from "../ui/theme";

export function UrlPreview(p: { app: AppModel; href: string; compact: boolean; testID: string }) {
  const active = MediaActive();
  const info = signal<LinkPreview | null | undefined>(undefined);
  const url = new URL(p.href, p.app.origin());
  const waiting = () => info() === undefined;
  const description = () => {
    if (waiting()) return "…";
    const text = info()?.description ?? "无法预览";
    return text.length > 85 ? text.slice(0, 85) + "…" : text;
  };
  effect(() => {
    if (!active() || mediaHidden()) return;
    return p.app.watchPreview(p.href, info.set);
  });
  const fallback = url.origin === p.app.origin() ? url.pathname + url.search + url.hash : p.href;
  const title = () => waiting() ? "…" : info()?.title || fallback;
  const lines = () => p.compact ? 1 : 3;
  return (
    <View role="link" accessibilityLabel={title()} testID={p.testID} onPress={() => p.app.openPage(url.href)}
      style={{ flexDirection: "row", marginTop: 8, borderRadius: 8, cursor: "pointer", overflow: "hidden",
        boxShadow: "0 0 0 1px " + colors().divider }}
      hoverStyle={{ backgroundColor: colors().highlight }} focusVisibleStyle={focus()}>
      <If when={info()?.thumbnail}>
        <ManagedImage src={asset(info()!.thumbnail!)} style={{ width: 100, alignSelf: "stretch", objectFit: "cover",
          backgroundColor: colors().bg }} />
      </If>
      <View style={{ flex: 1, minWidth: 0, padding: 16 }}>
        <Text style={[type(14, colors().fg, 700), { marginBottom: 8, lineHeight: 19, numberOfLines: lines() }]}>{title()}</Text>
        <If when={description()}>
          <Text style={[type(11.2), { lineHeight: 15, numberOfLines: lines() }]}>{description()}</Text>
        </If>
        <View style={[row, { marginTop: 8, height: 16 }]}>
          <If when={info()?.icon}>
            <ManagedImage src={asset(info()!.icon!)} style={{ width: 16, height: 16, marginRight: 4, objectFit: "contain" }} />
          </If>
          <Text style={[type(11.2), { lineHeight: 16, numberOfLines: 1, flexShrink: 1 }]}>
            {waiting() ? "…" : info()?.sitename || url.host}
          </Text>
        </View>
      </View>
    </View>
  );
}
