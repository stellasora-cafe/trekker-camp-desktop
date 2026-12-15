// SPDX-License-Identifier: Apache-2.0

import { mount, signal, Text, View, type ViewRef } from "nsh";
import { Window } from "nsh/desktop";
import { mediaStats } from "./media";
import { type } from "./theme";
import { UnicodeEmoji } from "./UnicodeEmoji";

function Probe() {
  const origin = "http://localhost:3000";
  const first = signal("🌙");
  const selected = signal("");
  const counts = signal("");
  let line: ViewRef;
  const report = () => {
    const m = mediaStats();
    counts.set([m.mounted, m.active, m.loads, m.errors].join("/"));
  };
  return (
    <View style={{ flex: 1, padding: 16, gap: 12, backgroundColor: "#ffffff" }}>
      <View ref={value => { line = value; }} selectable testID="line" onSelectionChange={event => selected.set(event.text)}>
        <Text style={type(24)}>旅人<UnicodeEmoji code={first()} origin={origin} size={24} />
          <UnicodeEmoji code="❤" origin={origin} size={24} />
          <UnicodeEmoji code="👩‍💻" origin={origin} size={24} />
          <UnicodeEmoji code="🏳️‍🌈" origin={origin} size={24} />
          <UnicodeEmoji code="营地" origin={origin} size={24} />
        </Text>
      </View>
      <View role="button" onPress={report}><Text style={type()}>统计</Text></View>
      <View role="button" onPress={() => first.set("⭐")}><Text style={type()}>换图</Text></View>
      <View role="button" onPress={() => line.selectAll()}><Text style={type()}>选择</Text></View>
      <Text style={type()}>{counts()}</Text>
      <Text style={type()}>{selected()}</Text>
    </View>
  );
}
mount(() => <Window id="main" title="Phoenix Unicode Emoji">{Probe}</Window>);
