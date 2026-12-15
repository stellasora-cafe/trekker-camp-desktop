// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, createMotion, effect, Text, View, windowSize } from "nsh";
import { reduceMotion, blurEffect } from "./preferences";
import { Icon } from "./control";
import { center, colors, fill, sheet, type } from "./theme";

// MkToast.vue
export function Toast(p: { text: string }) {
  const motion = createMotion({ enter: reduceMotion() ? undefined : {
    duration: 300, keyframes: { opacity: [0, 1], translateY: [-53, 0] },
  } });
  effect(() => {
    if (!p.text || reduceMotion()) return;
    const timer = setTimeout(() => void motion.play({
      duration: 300, keyframes: { opacity: [1, 0], translateY: [0, -53] },
    }), 4000);
    return () => clearTimeout(timer);
  });
  return (
    <View testID="notice-message" style={[sheet(), motion.style, {
      minWidth: Math.min(300, windowSize().width - 32), maxWidth: windowSize().width - 32,
      paddingVertical: 16, paddingHorizontal: 24, borderRadius: 8, pointerEvents: "none",
      boxShadow: "0 4px 16px rgba(0,0,0,0.3)",
    }]}>
      <Text accessibilityLiveRegion="polite" style={[type(14), { textAlign: "center" }]}>{p.text}</Text>
    </View>
  );
}

// MkWaitingDialog.vue and MkLoading.vue
export function WaitingDialog(p: { success: boolean; done(): void }) {
  const motion = createMotion({ enter: reduceMotion() ? undefined : {
    duration: 200, keyframes: { opacity: [0, 1], scale: [0.9, 1] },
  } });
  return (
    <View style={[fill, center, { backgroundColor: colors().modal, backdropFilter: blurEffect(4) }]}
      testID="waiting-backdrop" onPress={() => { if (p.success) p.done(); }}>
      <View style={[sheet(), center, motion.style, { width: 96, height: 96 }]} testID="waiting-dialog"
        accessibilityLiveRegion="polite" accessibilityLabel={p.success ? "完成" : "加载中"}>
        <If when={p.success} else={
          <Canvas testID="waiting-spinner" accessibilityElementsHidden style={{ width: 32, height: 32, opacity: 0.7,
            animationName: reduceMotion() ? "none" : "spin", animationDuration: 500,
            animationTimingFunction: "linear", animationIterationCount: "infinite" }} draw={cx => {
              cx.strokeStyle = colors().accent;
              cx.lineWidth = 32 / 7;
              cx.lineCap = "round";
              cx.globalAlpha = 0.275;
              cx.beginPath();
              cx.arc(16, 16, 96 / 7, 0, 2 * Math.PI);
              cx.stroke();
              cx.globalAlpha = 1;
              cx.beginPath();
              cx.arc(16, 16, 96 / 7, -Math.PI / 2, 0);
              cx.stroke();
            }} />
        }>
          <Icon name="check" size={32} color={colors().accent} />
        </If>
      </View>
    </View>
  );
}

function Dot(p: { delay: number }) {
  const motion = createMotion({ enter: reduceMotion() ? undefined : {
    duration: 1400, delay: p.delay, iterations: "infinite", easing: "easeInOut",
    keyframes: [{ opacity: 1 }, { offset: 0.4, opacity: 0 }, { offset: 0.8, opacity: 1 }, { opacity: 1 }],
  } });
  return <Text style={[type(12.6, colors().onAccent, 700), motion.style]}>.</Text>;
}

export function Ellipsis() {
  return <View style={{ flexDirection: "row" }}><Dot delay={0} /><Dot delay={160} /><Dot delay={320} /></View>;
}
