// SPDX-License-Identifier: Apache-2.0

import { Canvas, Path2D, signal, View, type ViewStyle } from "nsh";
import { windowState, type ResizeEdge, type WindowControl } from "nsh/desktop";
import { Tip } from "./control";
import { center, colors, fade, focus, row } from "./theme";

const maximized = () => windowState()?.mode === "maximized";
const controls = {
  minimize: new Path2D("M2 7.5h10"),
  maximize: new Path2D("M2.5 2.5h9v9h-9z"),
  restore: new Path2D("M4.5 4.5v-2h7v7h-2 M2.5 4.5h7v7h-7z"),
  close: new Path2D("M2.5 2.5l9 9m0 -9l-9 9"),
};

function FrameButton(p: { action: WindowControl; label: string }) {
  const over = signal(false);
  return (
    <View testID={"window-" + p.action} desktop={{ windowControl: p.action }}
      role="button" accessibilityLabel={p.label} tooltip={<Tip text={p.label} />}
      onMouseEnter={() => over.set(true)} onMouseLeave={() => over.set(false)}
      style={[center, fade(100), { width: 44, height: 40 }]}
      hoverStyle={{ backgroundColor: p.action === "close" ? "#e0485a" : colors().divider }}
      activeStyle={{ opacity: 0.65 }} focusVisibleStyle={focus()}>
      <Canvas style={{ width: 14, height: 14, pointerEvents: "none" }} draw={cx => {
        cx.strokeStyle = over() && p.action === "close" ? "#ffffff" : colors().fg;
        cx.lineWidth = 1;
        cx.stroke(p.action === "maximize" && maximized() ? controls.restore : controls[p.action]);
      }} />
    </View>
  );
}

export function FrameButtons() {
  return (
    <View style={[row, { position: "absolute", top: 0, right: 0, height: 40 }]}>
      <FrameButton action="minimize" label="最小化" />
      <FrameButton action="maximize" label={maximized() ? "还原" : "最大化"} />
      <FrameButton action="close" label="关闭" />
    </View>
  );
}

const grips: { edge: ResizeEdge; style: ViewStyle }[] = [
  { edge: "left", style: { width: 3, left: 0, top: 7, bottom: 7, cursor: "ew-resize" } },
  { edge: "right", style: { width: 3, right: 0, top: 7, bottom: 7, cursor: "ew-resize" } },
  { edge: "top", style: { height: 3, top: 0, left: 7, right: 7, cursor: "ns-resize" } },
  { edge: "bottom", style: { height: 3, bottom: 0, left: 7, right: 7, cursor: "ns-resize" } },
  { edge: "topLeft", style: { width: 7, height: 7, left: 0, top: 0, cursor: "nwse-resize" } },
  { edge: "bottomRight", style: { width: 7, height: 7, right: 0, bottom: 0, cursor: "nwse-resize" } },
  { edge: "topRight", style: { width: 7, height: 7, right: 0, top: 0, cursor: "nesw-resize" } },
  { edge: "bottomLeft", style: { width: 7, height: 7, left: 0, bottom: 0, cursor: "nesw-resize" } },
];

export function ResizeEdges() {
  return (
    <If when={!windowState() || windowState()?.mode === "normal"}>
      <Each of={grips} key={grip => grip.edge}>
        {grip => <View desktop={{ windowResize: grip().edge }} style={[{ position: "absolute" }, grip().style]} />}
      </Each>
    </If>
  );
}
