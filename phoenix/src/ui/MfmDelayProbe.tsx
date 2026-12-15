// SPDX-License-Identifier: Apache-2.0

import { AnimatedValue, mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { MotionCovered } from "./media";
import { RichText } from "./RichText";

// This test window reads only the three native clocks driving its RichText.
const clocks = new Set<AnimatedValue>();
const mod = AnimatedValue.prototype.mod;
AnimatedValue.prototype.mod = function (value) {
  clocks.add(this);
  return mod.call(this, value);
};

const covered = signal(false);
const visible = signal(false);
const report = signal("");
const source = "$[twitch.delay=1s,speed=2s 风] $[shake.delay=1s,speed=2s 海] $[rainbow.delay=1s,speed=2s 星]";
const read = async () => {
  const values = await Promise.all(Array.from(clocks, clock => clock.getValue()));
  report.set(values.map(t => t < 0 ? "等待" : Math.round(t * 100)).join("/"));
};

mount(() => <Window id="main" title="延迟阶段">{() => (
  <MotionCovered.Provider value={covered}>
    <View style={{ padding: 20, gap: 8 }}>
      <View onPress={() => visible.update(value => !value)}><Text>挂载</Text></View>
      <View onPress={() => covered.update(value => !value)}><Text>遮挡</Text></View>
      <View onPress={read}><Text>读数</Text></View>
      <Text testID="phases">{report()}</Text>
      <If when={visible()}>
        <RichText text={source} open={() => {}} origin="http://localhost:3000" size={18} />
      </If>
    </View>
  </MotionCovered.Provider>
)}</Window>);
