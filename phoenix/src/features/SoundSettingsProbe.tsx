// SPDX-License-Identifier: Apache-2.0

import { cleanup, mount, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { createSoundEngine, soundSettings } from "../platform/sound";

// Headless decodes only WAV. Generate a millisecond of 16-bit silence.
function silence(rate: number) {
  const count = rate / 500;
  const bytes = new Uint8Array(44 + count);
  const header = new DataView(bytes.buffer);
  bytes.set([82, 73, 70, 70], 0);
  bytes.set([87, 65, 86, 69, 102, 109, 116, 32], 8);
  bytes.set([100, 97, 116, 97], 36);
  header.setUint32(4, 36 + count, true);
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(40, count, true);
  return "data:audio/wav;base64," + btoa(String.fromCharCode(...bytes));
}

function Probe() {
  const prefs = soundSettings();
  prefs.on.noteMy.volume = 0.5;
  let resource = silence(8000);
  const sound = createSoundEngine({
    settings: () => prefs, hidden: () => false, file: async () => { throw Error(); },
    asset: path => path === "/client-assets/sounds/syuilo/n-cea-4va.mp3" ? resource : "http://localhost:3000" + path,
  });
  cleanup(sound.reset);
  return <View style={{ padding: 12, gap: 12 }}>
    <View onPress={() => { void sound.play("noteMy"); }}><Text>发帖</Text></View>
    <View onPress={() => { resource = silence(16000); }}><Text>更换资源</Text></View>
    <View onPress={() => { void sound.preview({ type: "syuilo/queue-jammed", volume: 0.5 }); }}><Text>试听长音频</Text></View>
    <View onPress={sound.reset}><Text>退出登录</Text></View>
  </View>;
}
mount(() => <Window id="main" title="Phoenix 提示音">{Probe}</Window>);
