// SPDX-License-Identifier: Apache-2.0
import { createMotion, mount, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { Application, Window } from "nsh/desktop";

const modes = ["plain", "blur", "motion", "input", "multiline", "autofocus", "autofocus", "blur", "input", "plain"];
const mode = signal("");
const label = signal("boot");
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

async function drive() {
  await sleep(2200);
  for (let i = 0; i < modes.length; i++) {
    label.set("pre-" + i + "-" + modes[i]);
    await sleep(450);
    for (let count = 0; count < 10; count++) {
      mode.set(modes[i]);
      await sleep(170);
      mode.set("");
      await sleep(120);
    }
    await sleep(600);
    label.set("end-" + i + "-" + modes[i]);
    await sleep(620);
  }
  await sleep(1500);
  Application.quit();
}

function Panel() {
  const kind = mode();
  const motion = kind === "motion" ? createMotion({ enter: { duration: 110,
    keyframes: { opacity: [0, 1], scale: [0.9, 1] },
  } }) : null;
  return <View style={[motion?.style, { width: 460, height: 220, backgroundColor: "#ffffff",
    backdropFilter: kind === "blur" ? "blur(4px)" : "none" }]}>
    <Text>旅人营地 · 资源生命周期</Text>
    <If when={kind === "input" || kind === "multiline" || kind === "autofocus"}>
      <Input multiline={kind !== "input"} autoFocus={kind === "autofocus"} placeholder="发帖"
        style={{ height: 100, fontSize: 15 }} />
    </If>
  </View>;
}

function Check() {
  void drive();
  return <Window id="main" title={label()} defaultSize={{ width: 720, height: 540 }} activate={false}>
    <View style={{ flex: 1, backgroundColor: "#eef2f8" }}>
      <Text>{label()}</Text>
      <If when={mode()}><Panel /></If>
    </View>
  </Window>;
}
mount(Check);
