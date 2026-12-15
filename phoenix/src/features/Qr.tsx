// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, colorScheme, computed, Scroll, Text, View } from "nsh";
import { PhoenixQr } from "phoenix-native";
import type { AppModel } from "../app/model";
import { Avatar, CampMark } from "../ui/Avatar";
import { Button } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { center, colors, contentWidth, scrollbar, type } from "../ui/theme";

// qr.show.vue uses the server's hue with 100% saturation and 18/97% lightness.
function theme(source: string | null | undefined) {
  const hex = /^#([a-f0-9]{6})$/i.exec(source ?? "")?.[1] ?? "86b300";
  const [r, g, b] = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
  const hi = Math.max(r, g, b);
  const delta = hi - Math.min(r, g, b);
  const hue = delta === 0 ? 0 : hi === r ? (g - b) / delta : hi === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  function rgb(l: number) {
    const channel = (offset: number) => {
      const k = (offset + 2 * hue + 12) % 12;
      return Math.round(255 * (l - Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return "rgb(" + channel(0) + "," + channel(8) + "," + channel(4) + ")";
  }
  return { ink: rgb(0.18), paper: rgb(0.97) };
}

export function ProfileQr(p: { app: AppModel }) {
  const app = p.app;
  const me = () => app.account()!;
  const url = app.origin() + "/users/" + me().id;
  const code = PhoenixQr.matrix(url);
  const t = computed(() => theme(app.site().themeColor));
  const size = () => Math.min(230, Math.max(120, contentWidth() - 40));
  return (
    <Scroll testID="profile-qr" smoothWheel scrollbar={scrollbar()} style={{ flex: 1 }}
      contentStyle={{ flexGrow: 1, alignItems: "center", padding: 20 }}>
      <Button round icon="scan" label="扫描" testID="qr-read" onPress={() => app.openWeb("/qr")} />
      <View style={[center, { flexGrow: 1, paddingTop: 16 }]}>
        <View style={[center, { width: size(), height: size(), borderRadius: 12, overflow: "hidden", backgroundColor: t().paper }]}>
          <Canvas testID="qr-code" accessibilityLabel={url} style={{ width: size(), height: size() }} draw={(cx, box) => {
            const n = code.length;
            const unit = box.width / (n + 6);
            cx.scale(unit, unit);
            cx.translate(3, 3);
            cx.fillStyle = t().ink;
            cx.beginPath();
            for (let y = 0; y < n; ++y) for (let x = 0; x < n; ++x) {
              if (code[y][x] !== "1" || (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7)) continue;
              cx.moveTo(x + 1, y + 0.5);
              cx.arc(x + 0.5, y + 0.5, 0.5, 0, 2 * Math.PI);
            }
            cx.fill();
            for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
              cx.beginPath();
              cx.roundRect(x + 0.5, y + 0.5, 6, 6, 1.9);
              cx.strokeStyle = t().ink;
              cx.lineWidth = 1;
              cx.stroke();
              cx.beginPath();
              cx.arc(x + 3.5, y + 3.5, 1.5, 0, 2 * Math.PI);
              cx.fill();
            }
          }} />
          <View style={{ position: "absolute", backgroundColor: t().paper, padding: size() * 16 / 600 }}>
            <CampMark src={app.site().iconUrl} size={size() / 4} radius={8} />
          </View>
        </View>
        <View style={[center, { marginVertical: 28 }]}>
          <Avatar user={me()} size={58} />
          <Text style={[type(15.4, colors().fg, 700), { marginTop: 16 }]}>{me().name || me().username}</Text>
          <Text style={type()}>{"@" + me().username + "@" + new URL(app.origin()).host}</Text>
        </View>
        <ManagedImage src={app.asset("/client-assets/trekker-camp/branding/wordmark-" +
          (colorScheme() === "dark" ? "light" : "dark") + "-v1.png")}
          style={{ width: 180, height: 60, marginTop: 28, objectFit: "contain" }} />
      </View>
    </Scroll>
  );
}
