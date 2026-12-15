// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { View } from "nsh";
import { ColorArea, ColorField, ColorPicker, ColorSlider } from "nsh/base";
import { Popup } from "./Popup";
import { colors, fade, focus, type } from "./theme";

export function ColorInput(p: { id: string; label: string; value: string | null; locked: boolean; change(next: string): void }) {
  return <Popup width={268} trigger={toggle =>
    <View testID={p.id} role="button" accessibilityLabel={p.label} disabled={p.locked} onPress={toggle}
      focusVisibleStyle={focus()} hoverStyle={{ borderColor: colors().borderHover }}
      style={{ ...fade(100), transitionProperty: "border-color", backgroundColor: colors().panel, height: 42,
        paddingHorizontal: 12, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: colors().border,
        opacity: p.locked ? 0.7 : 1, cursor: p.locked ? "not-allowed" : "pointer" }}>
      <View style={{ flex: 1, backgroundColor: p.value || "#000000" }} />
    </View>}>
    {() => <ColorPicker value={p.value || "#000000"} format="hex" disabled={p.locked}
      onChange={event => p.change(event.formatted)} style={{ gap: 12, padding: 8 }}>
      <ColorArea testID={p.id + "-area"} accessibilityLabel={p.label} style={{ width: 240, height: 144, flexShrink: 0 }}
        panelStyle={{ borderRadius: 5 }}
        fillThumb thumbStyle={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: "#ffffff" }} />
      <ColorSlider testID={p.id + "-hue"} channel="hue" accessibilityLabel="色相" style={{ width: 240, height: 16, flexShrink: 0 }}
        trackStyle={{ height: 14, borderRadius: 7 }}
        fillThumb thumbStyle={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: "#ffffff" }} />
      <ColorField format="hex" accessibilityLabel={p.label} testID={p.id + "-hex"}
        style={{ ...type(), borderWidth: 1, borderColor: colors().border, borderRadius: 8, padding: 8, height: 40 }} />
    </ColorPicker>}
  </Popup>;
}
