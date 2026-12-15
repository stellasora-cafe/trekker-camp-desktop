// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal, Text, View } from "nsh";
import { ManagedImage as Image } from "./ManagedImage";
import type { User } from "../camp/types";
import { asset, center, colors, fill, type } from "./theme";
import fallback from "./branding/app-icon-192-v1.png";

export function CampMark(p: { src: string; size: number; radius?: number }) {
  const failed = signal("");
  return (
    <Image src={p.src && failed() !== asset(p.src) ? asset(p.src) : fallback} placeholder={fallback}
      accessibilityLabel="旅人营地" onError={() => failed.set(asset(p.src))}
      style={{ width: p.size, height: p.size, borderRadius: p.radius ?? 0, objectFit: "cover" }} />
  );
}

export function Avatar(p: { user: User; size: number; status?: boolean }) {
  const failed = signal("");
  const initial = () => Array.from(p.user.name || p.user.username)[0]?.toUpperCase() ?? "";
  const online = () => p.user.onlineStatus;
  return (
    <View style={{ width: p.size, height: p.size, flexShrink: 0 }}>
      <View style={[fill, center, { borderRadius: p.size / 2, backgroundColor: colors().button, overflow: "hidden" }]}>
        <If when={p.user.avatarUrl && failed() !== asset(p.user.avatarUrl)}
          else={<Text style={type(Math.round(p.size * 0.42), colors().navText, 600)}>{initial()}</Text>}>
          <Image src={asset(p.user.avatarUrl)} accessibilityLabel={p.user.name || p.user.username}
            onError={() => failed.set(asset(p.user.avatarUrl))} fadeDuration={0} style={[fill, { objectFit: "cover" }]} />
        </If>
      </View>
      <Each of={p.user.avatarDecorations ?? []} key={d => d.id}>
        {d => (
          <Image src={asset(d().url)} style={{ position: "absolute", width: p.size * 2, height: p.size * 2,
            left: p.size * ((d().offsetX ?? 0) - 0.5), top: p.size * ((d().offsetY ?? 0) - 0.5),
            rotate: (d().angle ?? 0) * 360 + "deg", scale: [d().flipH ? -1 : 1, 1], pointerEvents: "none" }} />
        )}
      </Each>
      <If when={p.status && online() && online() !== "unknown"}>
        <View style={{ position: "absolute", right: -1, bottom: -1, width: p.size * 0.29, height: p.size * 0.29,
          borderRadius: p.size / 2, borderWidth: 2, borderColor: colors().panel,
          backgroundColor: online() === "online" ? colors().success : online() === "active" ? colors().indicator : colors().navText }} />
      </If>
    </View>
  );
}
