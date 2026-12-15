// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { effect, signal, Text, View, windowSize, type ViewRef } from "nsh";
import { Dialog } from "nsh/base";
import { Button } from "../ui/control";
import { reduceMotion } from "../ui/preferences";
import { colors, fill, row, sheet, type } from "../ui/theme";

const steps = [
  ["正文", "在此输入要发布的内容。"],
  ["工具栏", "可在此添加文件和投票、设置注释和话题标签、插入表情符号和提及等。"],
  ["账号菜单", "可在此切换发帖用的账号、查看账户下保存的草稿及定时发送帖。"],
  ["可见性", "可在此设置帖子的公开范围。"],
  ["菜单", "可在此进行保存草稿、设置定时发帖、设置回应等其它操作。"],
  ["发帖按钮", "发布帖子。也可用 Ctrl + Enter / Cmd + Enter 来发帖。"],
];

export function ComposerTour(p: { anchors: ViewRef[]; done(): void }) {
  const step = signal(0);
  const spot = signal({ x: 0, y: 0, width: 0, height: 0 });
  const height = signal(144);
  const width = () => Math.min(500, windowSize().width - 20, 190 + steps[step()][1].length * 10);
  const left = () => Math.min(windowSize().width - width() - 10,
    Math.max(10, spot().x + (spot().width - width()) / 2));
  const top = () => Math.max(8, Math.min(windowSize().height - height() - 8,
    spot().y >= height() + 16 ? spot().y - height() - 8 : spot().y + spot().height + 8));
  const shade = { position: "absolute" as const, backgroundColor: "#000a" };
  const small = { height: 32, paddingHorizontal: 12 };
  let layer: ViewRef | undefined;
  effect(() => {
    const target = p.anchors[step()];
    let mounted = true;
    let frame = 0;
    async function locate() {
      const rect = await target?.measure();
      if (!mounted) return;
      if (rect) {
        const x = rect.pagePosition.x - 8, y = rect.pagePosition.y - 8;
        const width = rect.bounds.size.width + 16, h = rect.bounds.size.height + 16;
        const previous = spot();
        if (previous.x !== x || previous.y !== y || previous.width !== width || previous.height !== h) {
          if (previous.width && !reduceMotion()) layer?.animateLayout({ type: "bezier", duration: 200, bezier: [0, 0, 0.58, 1] });
          spot.set({ x, y, width, height: h });
        }
      }
      frame = requestAnimationFrame(locate);
    }
    void locate();
    return () => { mounted = false; cancelAnimationFrame(frame); };
  });
  return <Dialog testID="post-tour-dialog" accessibilityLabel={steps[step()][0]} animation="none"
    backdropStyle={{ backgroundColor: "transparent" }} style={{ ...fill, backgroundColor: "transparent" }} onCancel={p.done}>
    <View ref={node => { layer = node; }} style={fill}>
      <View style={{ ...shade, top: 0, left: 0, right: 0, height: Math.max(0, spot().y) }} />
      <View style={{ ...shade, top: spot().y + spot().height, left: 0, right: 0, bottom: 0 }} />
      <View style={{ ...shade, top: spot().y, left: 0, width: Math.max(0, spot().x), height: spot().height }} />
      <View style={{ ...shade, top: spot().y, left: spot().x + spot().width, right: 0, height: spot().height }} />
      <View testID={"post-tour-spot-" + step()} style={{ position: "absolute", left: spot().x, top: spot().y,
        width: spot().width, height: spot().height, borderWidth: 1, borderRadius: 8, borderColor: colors().accent,
        backgroundColor: colors().tinted, animationName: reduceMotion() ? "none" : "pulse",
        animationDuration: 1000, animationIterationCount: "infinite" }} />
      <View onLayout={e => height.set(e.bounds.size.height)} accessibilityLiveRegion="polite"
        style={{ ...sheet(), position: "absolute", left: left(), top: top(), width: width(), paddingHorizontal: 20,
          paddingVertical: 16, gap: 10, boxShadow: "0 4px 24px rgba(0,0,0,0.3)" }}>
        <Text style={type(14, colors().title, 700)}>{steps[step()][0]}</Text>
        <Text style={type()}>{steps[step()][1]}</Text>
        <View style={[row, { gap: 8 }]}>
          <If when={step() > 0}>
            <Button testID="post-tour-prev" style={small} label="返回" icon="arrow-left" onPress={() => step.update(v => v - 1)} />
          </If>
          <If when={step() < steps.length - 1} else={
            <Button testID="post-tour-done" style={small} label="完成" primary icon="check" onPress={p.done} />
          }>
            <Button testID="post-tour-next" style={small} label="下一个" primary icon="arrow-right" onPress={() => step.update(v => v + 1)} />
          </If>
        </View>
      </View>
    </View>
  </Dialog>;
}
