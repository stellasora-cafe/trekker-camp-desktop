// SPDX-License-Identifier: Apache-2.0
// Isolated test window. Count native channel starts and stops at their JS API.
import { AnimatedValue, mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { MediaActive, mediaHidden, setMediaBackground } from "./media";
import { MfmMotion } from "./MfmMotion";
import { mfmStats } from "./mfm";

let births = 0;
let mounts = 0;
let stopped = 0;
const channels = new Set<AnimatedValue>();
const keyframes = AnimatedValue.prototype.keyframes;
const stop = AnimatedValue.prototype.stop;
AnimatedValue.prototype.keyframes = function (frames, timing) {
  births++;
  channels.add(this);
  return keyframes.call(this, frames, timing);
};
AnimatedValue.prototype.stop = function () {
  if (channels.delete(this)) stopped++;
  return stop.call(this);
};

// Maximum overlap. New positions on each birth, 500 ms apart, 1,990 ms lives.
let draw = 0;
Math.random = () => {
  const i = draw++;
  const id = Math.floor(i / 5);
  return [((id * 2 + 1) % 10) / 10, id % 2 ? 0.75 : 0.25, 0.99, (id % 5) / 5, 0][i % 5];
};

function Child() {
  mounts++;
  return <Text>旅 人 营 地</Text>;
}

function Probe() {
  const active = signal(true);
  const shown = signal(false);
  const report = signal("");
  const action = (label: string, handle: () => void) =>
    <View role="button" onPress={handle} style={{ padding: 8 }}><Text>{label}</Text></View>;
  return (
    <View style={{ flex: 1, backgroundColor: "#ffffff", padding: 36, gap: 18 }}>
      <MediaActive.Provider value={active}>
        <If when={shown()}>
          <View style={{ alignItems: "flex-start" }}>
            <MfmMotion fn={{ kind: "fn", name: "sparkle", children: [] }} copy="旅 人 营 地"
              style={{ fontSize: 40, color: "#252545" }}>
              <Child />
            </MfmMotion>
          </View>
        </If>
      </MediaActive.Provider>
      <View style={{ flexDirection: "row" }}>
        {action("读数", () => {
          report.set([births, channels.size, stopped, mounts, mfmStats().activeAnimations].join("/"));
        })}
        {action("切页", () => active.update(value => !value))}
        {action("隐藏", () => setMediaBackground(!mediaHidden()))}
        {action("挂载开关", () => shown.update(value => !value))}
      </View>
      <Text>{report()}</Text>
    </View>
  );
}

mount(() => <Window id="main" title="Phoenix MFM Sparkle">{Probe}</Window>);
