// SPDX-License-Identifier: Apache-2.0

import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { Media } from "../features/Media";
import { MediaViewer } from "../features/MediaViewer";
import { ManagedImage } from "./ManagedImage";
import { clearMedia, MediaActive, mediaHidden, mediaStats, prefetchMedia, setMediaBackground, STATIC_IMAGE_WINDOW } from "./media";
import icon from "./branding/app-icon-192-v1.png";

const app = { openExternal() {} };
const sensitive = {
  id: "private", name: "预览测试", url: icon.url, thumbnailUrl: icon.url, isSensitive: true, type: "image/png",
};

function Probe() {
  setMediaBackground(false);
  const page = signal(true);
  const present = signal(true);
  const file = signal(sensitive);
  const multiple = signal(false);
  const tiles = [1, 2, 0, 1, 2].map((ratio, i) => !ratio ? sensitive : {
    ...sensitive, id: "abcde"[i], name: "公开 " + (i + 1), isSensitive: false, properties: { width: 192 * ratio, height: 192 },
  });
  const report = signal("");
  const counted = signal("");
  const show = () => {
    const s = mediaStats();
    report.set([s.mounted, s.active, s.decodedLimit, s.encodedLimit, s.prefetchRunning, s.prefetchQueued].join("/"));
  };
  const check = () => {
    const one = prefetchMedia(icon.url);
    const two = prefetchMedia(icon.url);
    if (one === two) counted.set("预取已合并");
    void one.catch(() => counted.set("旧请求已失效"));
    void two.catch(() => {});
  };
  const pressure = () => {
    for (let i = 0; i <= STATIC_IMAGE_WINDOW; i++) {
      void prefetchMedia(icon.url + "?test=" + i).catch(() => {
        if (i === 0) counted.set("已淘汰旧验证");
      });
    }
  };
  const action = (name: string, onPress: () => void) => (
    <View testID={name} role="button" onPress={onPress} style={{ padding: 6 }}><Text>{name}</Text></View>
  );
  return (
    <View style={{ flex: 1, padding: 12, gap: 8 }}>
      <Text>{report()}</Text>
      <Text>{counted()}</Text>
      <Text>{mediaHidden() ? "后台模式" : "前台模式"}</Text>
      <View style={{ flexDirection: "row", gap: 18 }}>
        {action("读数", show)}
        {action("切页", () => page.update(value => !value))}
        {action("后台", () => setMediaBackground(true))}
        {action("前台", () => setMediaBackground(false))}
        {action("卸载", () => present.set(false))}
        {action("预取", check)}
        {action("清理", clearMedia)}
        {action("换图", () => file.set({ ...sensitive, name: "新预览" }))}
        {action("队列", pressure)}
        {action("多图", () => multiple.update(value => !value))}
      </View>
      <MediaViewer app={app}>
        <MediaActive.Provider value={page}>
          <If when={present()}>
            <ManagedImage src={icon} accessibilityLabel="常驻图" testID="pinned" style={{ width: 72, height: 72 }} />
            <Media app={app} files={multiple() ? tiles : [file()]} compact />
          </If>
        </MediaActive.Provider>
      </MediaViewer>
    </View>
  );
}

mount(() => <Window id="main" defaultSize={{ width: 800, height: 480 }}>{Probe}</Window>);
