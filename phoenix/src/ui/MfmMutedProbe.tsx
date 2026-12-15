// SPDX-License-Identifier: Apache-2.0

import { Clipboard, mount, signal, Text, View, type ViewRef } from "nsh";
import { Window } from "nsh/desktop";
import { createEmojiMute, EmojiMute } from "./emojiMute";
import { Emoji } from "./RichText";
import { UnicodeEmoji } from "./UnicodeEmoji";
import { Assets } from "./theme";

const origin = "http://localhost:3000";
const code = ":stella_sora_148934:";
const gif = origin + "/client-assets/camp/emojis/stella-sora/stella_sora_148934.gif";
const store = createEmojiMute(() => {});
store.restore([code, "🌙"]);
const shown = signal(false);
const bypass = signal(false);
const trace = signal("");
const resolved = new Set<string>();
let selection: ViewRef;

mount(() => <Window id="main" title="MFM 表情屏蔽">{() => (
  <Assets.Provider value={url => { resolved.add(url); return url; }}>
    <EmojiMute.Provider value={store}>
      <View>
        <View role="button" onPress={() => shown.set(true)}><Text>显示</Text></View>
        <View role="button" onPress={() => bypass.set(true)}><Text>例外</Text></View>
        <View role="button" onPress={() => trace.set(Array.from(resolved).join("|"))}><Text>资源</Text></View>
        <View role="button" onPress={() => selection.selectAll()}><Text>复制</Text></View>
        <View testID="row" selectable ref={view => { selection = view; }}
          onSelectionChange={event => { if (event.text) void Clipboard.writeText(event.text); }}>
          <If when={shown()}>
            <Text>出发<Emoji name={code} origin={origin} url={gif} size={32} ignoreMuted={bypass()} /><UnicodeEmoji
              code="🌙" origin={origin} size={16} ignoreMuted={bypass()} />归来</Text>
          </If>
        </View>
        <Text>{trace()}</Text>
      </View>
    </EmojiMute.Provider>
  </Assets.Provider>
)}</Window>);
