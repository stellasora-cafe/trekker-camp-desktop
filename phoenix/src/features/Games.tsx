// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, View } from "nsh";
import type { AppModel } from "../app/model";
import { ManagedImage } from "../ui/ManagedImage";
import { colors, contentWidth, scrollbar, sheet } from "../ui/theme";

const games = [
  { id: "bubble-game", title: "泡泡游戏" },
  { id: "reversi", title: "Reversi" },
];

export function Games(p: { app: AppModel }) {
  const gap = () => contentWidth() < 500 ? 12 : contentWidth() < 800 ? 16 : 24;
  return (
    <Scroll testID="games" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}>
      <View style={{ padding: gap(), width: "100%", maxWidth: 800, alignSelf: "center", gap: gap() }}>
        <Each of={games} key={game => game.id}>
          {game => (
            <View role="link" accessibilityLabel={game().title} testID={"game-" + game().id}
              onPress={() => p.app.openPage("/" + game().id)}
              style={[sheet(), { cursor: "pointer", overflow: "hidden" }]}
              focusVisibleStyle={{ outlineWidth: 2, outlineOffset: -2, outlineColor: colors().focus }}>
              <ManagedImage src={p.app.asset("/client-assets/trekker-camp/characters/maou/" + game().id + "-logo-v1.png")}
                style={{ height: 200, width: "100%", objectFit: "contain" }} />
            </View>
          )}
        </Each>
      </View>
    </Scroll>
  );
}
