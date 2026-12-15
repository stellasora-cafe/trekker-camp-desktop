// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, cleanup, createAnimatedValue, effect, Path2D, View, type JSX } from "nsh";
import { reduceMotion, blurEffect } from "./preferences";
import { Dialog } from "nsh/base";
import { Button } from "./control";
import { center, colors, row, sheet } from "./theme";

/** MkSystemIcon's question mark and circle share one native progress value. */
function QuestionIcon() {
  const path = new Path2D("M80,92L79.991,84C88.799,83.98 96,76.962 96,68C96,59.038 88.953,52 79.991,52C71.03,52 64,59.038 64,68");
  const progress = createAnimatedValue(0);
  const gap = progress.mul(-1).add(1);
  effect(() => {
    if (reduceMotion()) progress.set(1);
    else void progress.timing(1, { duration: 500, easing: [0, 0, 0.25, 1] });
  });
  cleanup(() => { void progress.stop(); });
  return (
    <Canvas accessibilityElementsHidden style={{ alignSelf: "center", width: 45, height: 45 }} draw={(cx, size) => {
      cx.scale(size.width / 160, size.height / 160);
      cx.strokeStyle = cx.fillStyle = colors().fg;
      cx.lineWidth = 8;
      cx.lineCap = cx.lineJoin = "round";
      cx.globalAlpha = progress;
      const circumference = 112 * Math.PI;
      cx.setLineDash([circumference, circumference]);
      cx.lineDashOffset = gap.mul(circumference);
      cx.beginPath();
      cx.arc(80, 80, 56, -Math.PI / 2, 1.5 * Math.PI);
      cx.stroke();
      const length = 8 + 24 * Math.PI;
      cx.setLineDash([length, length]);
      cx.lineDashOffset = gap.mul(length);
      cx.stroke(path);
      cx.beginPath();
      cx.arc(80, 108, 4, 0, 2 * Math.PI);
      cx.fill();
    }} />
  );
}

export function Confirm(p: {
  id: string;
  label: string;
  description: string;
  cancel(): void;
  confirm(): void;
  children?: JSX.Element;
}) {
  return (
    <Dialog role="alertdialog" testID={p.id + "-dialog"} animation={reduceMotion() ? "none" : "fade"}
      accessibilityLabel={p.label} accessibilityDescription={p.description} onCancel={p.cancel}
      backdropStyle={{ backgroundColor: colors().modal, backdropFilter: blurEffect(4) }}
      style={{ ...sheet(), alignSelf: "center", margin: "auto", minWidth: 320, maxWidth: 480,
        borderRadius: 16, padding: 32, gap: 16 }}>
      <QuestionIcon />
      <View style={{ alignSelf: "center", maxWidth: "100%" }}>
        {p.children}
      </View>
      <View style={[row, center, { gap: 8 }]}>
        <Button round primary testID={p.id + "-confirm"} label="OK" onPress={p.confirm} style={{ minWidth: 92 }} />
        <Button round testID={p.id + "-cancel"} label="取消" onPress={p.cancel} style={{ minWidth: 92 }} />
      </View>
    </Dialog>
  );
}
