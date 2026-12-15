// SPDX-License-Identifier: Apache-2.0
import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import type { Draft } from "../app/model";
import { newestFirst } from "../camp/model";
import type { DriveFile, Page } from "../camp/types";
import { mediaStats } from "../ui/media";
import icon from "../ui/branding/app-icon-192-v1.png";
import { DrivePicker } from "./ComposerDialogs";

const file = (n: number): DriveFile => ({
  id: "f" + n, name: n + ".png", type: "image/png", url: icon.url, thumbnailUrl: icon.url, isSensitive: n === 2,
});

function Probe() {
  const opened = signal(false);
  const draft = signal<Draft>({ text: "", cw: null, visibility: "public", reply: null, files: [] });
  const report = signal("");
  let total = 307;
  let failAfter: number | undefined;
  let delayed = false;
  let previous = 0;
  let peak = 0;
  let peakActive = 0;
  function start(count: number, options: { attached?: number; failAfter?: number; delayed?: boolean } = {}) {
    total = count;
    previous = peak = peakActive = 0;
    failAfter = options.failAfter;
    delayed = !!options.delayed;
    draft.update(d => ({ ...d, files: Array.from({ length: options.attached ?? 0 }, (_, i) => file(i ? 400 + i : 3)) }));
    opened.set(true);
  }
  const observed = () => {
    const { mounted, active } = mediaStats();
    peak = Math.max(peak, mounted);
    peakActive = Math.max(peakActive, active);
  };
  const read = () => report.set([peak, previous, mediaStats().mounted, peakActive].join("/"));
  const app = {
    draft,
    addDriveFiles(files: DriveFile[]) { draft.update(d => ({ ...d, files: d.files.concat(files) })); },
    async browseDrive(page: Page = {}) {
      observed();
      const { limit = 0, sinceId, untilId } = page;
      // The real endpoint returns sinceId pages in ascending creation order.
      const at = Number((sinceId || untilId || "f0").slice(1));
      if (failAfter === at) { failAfter = undefined; throw Error("offline"); }
      if (sinceId) previous++;
      const result = [];
      for (let i = 1; i <= limit; i++) {
        const n = at + (sinceId ? -i : i);
        if (n < 1 || n > total) break;
        result.push(file(n));
      }
      if (delayed) await new Promise<void>(resolve => setTimeout(resolve, 500));
      return newestFirst(result, page);
    },
  };
  function close() {
    observed();
    opened.set(false);
    read();
  }
  return (
    <Window id="main" title="Drive picker">
      <View style={{ flex: 1 }}>
        <Text onPress={() => start(307)}>浏览网盘</Text>
        <Text onPress={() => start(3, { attached: 15 })}>只剩一格</Text>
        <Text onPress={() => start(0, { failAfter: 0 })}>离线重试</Text>
        <Text onPress={() => start(33, { failAfter: 25 })}>翻页重试</Text>
        <Text onPress={() => start(4, { delayed: true })}>迟到响应</Text>
        <Text onPress={read}>卸载读数</Text>
        <Text>{"stats " + report()}</Text>
        <Text>{"files " + draft().files.map(f => f.id).join(",")}</Text>
        <If when={opened()}><DrivePicker app={app} close={close} /></If>
      </View>
    </Window>
  );
}
mount(Probe);
