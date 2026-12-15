// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { colorScheme, signal, Text, View } from "nsh";
import type { AppModel } from "../app/model";
import { Confirm } from "../ui/Confirm";
import { Switch } from "../ui/control";
import { reduceMotion } from "../ui/preferences";
import { center, colors, focus, row, sheet, type } from "../ui/theme";
import { ThemeGallery } from "./ThemeGallery";
export { ThemeInstall, ThemeManage } from "./ThemeManager";

// settings/theme.vue
const stars = [
  [35, 10, 2, 0], [28, 18, 4, -5], [40, 27, 2, -7],
  [11, 16, 2, 0], [17, 32, 3, 0], [28, 36, 2, 0],
];
const craters = [[10, 18, 4], [22, 28, 6], [25, 10, 8]];
const curve = "cubic-bezier(0.445, 0.05, 0.55, 0.95)";
const sync = "将深色模式与设备设置同步";
const question = "“" + sync + "” 已开启。要关闭同步并手动切换模式吗？";

export function ThemeSettings(p: { app: AppModel }) {
  return (
    <View style={{ gap: 18 }}>
      <ModeToggle app={p.app} />
      <ThemeGallery app={p.app} />
    </View>
  );
}

function ModeToggle(p: { app: AppModel }) {
  const dark = () => colorScheme() === "dark";
  const manual = () => p.app.ui().scheme !== "system";
  const confirm = signal(false);
  const toggle = () => {
    confirm.set(false);
    p.app.setUi({ scheme: dark() ? "light" : "dark" });
  };
  return (
    <View style={[sheet(), { paddingHorizontal: 24, paddingBottom: 16, borderRadius: 6 }]}>
      <View style={[row, center, { gap: 40, paddingVertical: 30 }]}>
        <Text style={type(14, dark() ? colors().fg : colors().accent)}>浅色</Text>
        <View testID="theme-toggle" role="switch" accessibilityLabel="深色" accessibilityState={{ checked: dark() }}
          onPress={() => manual() ? toggle() : confirm.set(true)} focusVisibleStyle={focus()}
          style={{ width: 90, height: 50, borderRadius: 30, cursor: "pointer", backgroundColor: dark() ? "#749DD6" : "#83D8FF",
            transitionProperty: "background-color", transitionDuration: reduceMotion() ? 0 : 200, transitionTimingFunction: curve }}>
          <View style={{ position: "absolute", left: 3, top: 3, zIndex: 1, width: 44, height: 44, borderRadius: 22,
            backgroundColor: dark() ? "#FFE5B5" : "#FFCF96", rotate: dark() ? 0 : -45, translate: [dark() ? 40 : 0, 0],
            transitionProperty: "transform,background-color", transitionDuration: reduceMotion() ? 0 : 400,
            transitionTimingFunction: "cubic-bezier(0.68,-0.55,0.265,1.55)" }}>
            <Each of={craters} key={crater => crater[0]}>
              {crater => <View style={{ position: "absolute", left: crater()[0], top: crater()[1], width: crater()[2],
                height: crater()[2], borderRadius: 8, backgroundColor: "#E8CDA5", opacity: dark() ? 1 : 0,
                transitionProperty: "opacity", transitionDuration: reduceMotion() ? 0 : 200, transitionTimingFunction: "ease-in-out" }} />}
            </Each>
          </View>
          <Each of={stars} key={star => star[1]}>
            {(star, index) => (
              <View style={{ position: "absolute", left: star()[0], top: star()[1], zIndex: index() === 1 ? 1 : 0,
                width: star()[2], height: star()[2], transformOrigin: "left top",
                scale: !dark() && index() < 3 ? [30 / star()[2], 3 / star()[2]] : [1, 1],
                opacity: index() < 3 || dark() ? 1 : 0, translate: [dark() ? star()[3] : index() < 3 ? 0 : 3, 0],
                borderRadius: 3, backgroundColor: "#ffffff", transitionProperty: "opacity,transform",
                transitionDuration: reduceMotion() ? 0 : 300, transitionTimingFunction: curve,
                transitionDelay: !reduceMotion() && dark() && index() >= 3 ? 100 * (index() - 1) : 0 }} />
            )}
          </Each>
        </View>
        <Text style={type(14, dark() ? colors().accent : colors().fg)}>深色</Text>
      </View>
      <Switch label={sync} testID="theme-auto" enabled={!manual()}
        onPress={() => p.app.setUi({ scheme: manual() ? "system" : colorScheme() })} />
      <If when={confirm()}>
        <Confirm id="manual-theme" label="主题" description={question} cancel={() => confirm.set(false)} confirm={toggle}>
          <Text style={type(14, colors().fg)}>{question}</Text>
        </Confirm>
      </If>
    </View>
  );
}
