// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { computed, List, signal, Text, View } from "nsh";
import type { AppModel } from "../app/model";
import { Button, MenuAction, Tip } from "../ui/control";
import { Emoji } from "../ui/RichText";
import { UnicodeEmoji } from "../ui/UnicodeEmoji";
import { center, colors, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { EmojiPopup } from "./EmojiPicker";

const columns = 8;
const cell = 42;

export function MutedEmojis(p: { app: AppModel }) {
  const mute = p.app.emojiMute;
  const expanded = signal(false);
  const values = computed(mute.values);
  const rows = computed(() => {
    const list = values();
    return Array.from({ length: Math.ceil(list.length / columns) }, (_, i) =>
      list.slice(i * columns, (i + 1) * columns));
  });
  return (
    <View style={{ ...sheet(), padding: 10 }}>
      <MenuAction label="屏蔽的表情符号" hint={values().length + " 个"} icon="mood-off" testID="muted-emojis"
        active={expanded()} onPress={() => expanded.update(value => !value)} />
      <If when={expanded()}>
        <View style={{ padding: 10, gap: 10 }}>
          <If when={values().length}>
            <List testID="muted-emoji-list" each={rows()} keyExtractor={items => items[0]}
              style={{ height: Math.min(rows().length, 3) * cell }} estimatedItemSize={cell}
              scrollbar={scrollbar()} smoothWheel>
              {items => <View style={[row, { height: cell }]}>
                <Each of={items()} key={code => code}>
                  {code => (
                    <View role="button" accessibilityLabel={"取消屏蔽 " + code()} testID={"unmute-" + code()}
                      onPress={() => mute.toggle(code())} tooltip={<Tip text={code()} />}
                      focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }}
                      style={[center, { width: cell, height: cell, borderRadius: 8, cursor: "pointer" }]}>
                      <If when={code().startsWith(":")} else={
                        <UnicodeEmoji ignoreMuted code={code()} size={24} origin={p.app.origin()} />
                      }>
                        <Emoji ignoreMuted name={code()} origin={p.app.origin()} size={30} normal />
                      </If>
                    </View>
                  )}
                </Each>
              </View>}
            </List>
          </If>
          <View style={[row, { gap: 12 }]}>
            <EmojiPopup app={p.app} select={code => mute.toggle(code)} trigger={toggle =>
              <Button primary label="添加" icon="plus" testID="mute-add" onPress={toggle} />} />
            <Text style={[type(12, colors().navText), { flex: 1 }]}>仅在本机对当前账号生效。点击已屏蔽的表情可恢复显示。</Text>
          </View>
        </View>
      </If>
    </View>
  );
}
