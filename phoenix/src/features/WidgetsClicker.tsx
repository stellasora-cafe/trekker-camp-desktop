// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, createAnimatedValue, effect, signal, Text, View } from "nsh";
import type { AppModel } from "../app/model";
import { Icon } from "../ui/control";
import { ManagedImage } from "../ui/ManagedImage";
import { MediaActive, mediaHidden, MotionCovered } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { center, colors, focus, row, type } from "../ui/theme";
import { Retry } from "./WidgetsData";

type Burst = { key: number; x: number; y: number; angle: number };

function PlusOne(p: { point: Burst; finish(): void }) {
  const progress = createAnimatedValue(0);
  const opacity = createAnimatedValue(1);
  let alive = true;
  void progress.timing(1, { duration: 1000, easing: [0, 0.5, 0, 1] });
  void opacity.timing(0, { duration: 1000, easing: [0.5, 0, 1, 0.5] })
    .then(() => { if (alive) p.finish(); });
  cleanup(() => { alive = false; void progress.stop(); void opacity.stop(); });
  return <View accessibilityElementsHidden style={[center, { position: "absolute", pointerEvents: "none",
    left: p.point.x - 32, top: p.point.y - 14, width: 64, height: 28,
    opacity, translate: [0, progress.mul(-50)], rotate: progress.mul(p.point.angle) }]}>
    <Text style={[type(18, "#ffffff", 700), { textShadow: "0 0 6px #000" }]}>+1</Text>
  </View>;
}

function Counter(p: { app: AppModel; userId: string }) {
  const api = p.app.widgetData();
  const owns = () => p.app.account()?.id === p.userId && p.app.widgetData() === api;
  const count = signal<number | null>();
  const rate = signal(0);
  const effects = signal<Burst[]>([]);
  const bounce = createAnimatedValue(1);
  let index = 0;
  let previous: number | undefined;
  const session = api.clicker(p.userId, owns, n => {
    if (n != null && previous == null) previous = n;
    count.set(n);
  });
  const tick = setInterval(() => {
    const n = count();
    if (n == null || previous == null) return;
    rate.set(n - previous);
    previous = n;
  }, 1000);
  const flush = setInterval(() => { void session.save(); }, 5000);
  cleanup(() => {
    clearInterval(tick);
    clearInterval(flush);
    void session.release();
    void bounce.stop();
  });
  effect(() => {
    if (!reduceMotion()) return;
    bounce.set(1);
    effects.set([]);
  });
  function press(x: number, y: number) {
    if (!owns() || count() == null) return;
    session.click();
    if (reduceMotion()) return;
    void bounce.keyframes([
      { offset: 0, value: 0.9 }, { offset: 0.19, value: 1.1 },
      { offset: 0.48, value: 0.95 }, { offset: 1, value: 1 },
    ], { duration: 700, easing: "ease" });
    const point = { key: ++index, x, y, angle: 45 - Math.random() * 90 };
    effects.update(items => [...items.slice(-31), point]);
  }
  function retry() { count.set(undefined); void session.retry(); }
  const image = () => p.app.asset("/client-assets/cookie.png");
  const failed = signal("");
  return <If when={count() != null} else={<Retry failed={count() === null} retry={retry} />}>
    <View testID="mkw-clicker" style={{ alignItems: "center", padding: 16, gap: 6 }}>
      <Text testID="widget-clicker-cps" style={[type(14), { position: "absolute", left: 12, top: 12, opacity: 0.5 }]}>
        {rate().toLocaleString() + "cps"}
      </Text>
      <View style={[row, { gap: 5 }]}>
        <Icon name="cookie" size={13} />
        <Text testID="widget-clicker-count" style={[type(18.2), { lineHeight: 28 }]}>{count()?.toLocaleString()}</Text>
      </View>
      <View testID="widget-clicker-cookie" role="button" accessibilityLabel={"点击器 " + count()?.toLocaleString()}
        onPress={event => press(event.clickCount ? event.position.x : 45, event.clickCount ? event.position.y : 45)}
        style={[center, { width: 90, height: 90, cursor: "pointer", borderRadius: 45, transitionProperty: "scale",
          transitionDuration: reduceMotion() ? 0 : 100, transitionTimingFunction: "ease" }]}
        activeStyle={{ scale: reduceMotion() ? 1 : 0.9 }} focusVisibleStyle={focus()}>
        <View style={{ scale: bounce, pointerEvents: "none" }}>
          <If when={image() && failed() !== image()} else={<Icon name="cookie" size={85} color={colors().accent} />}>
            <ManagedImage src={image()} onError={() => failed.set(image())} style={{ width: 90, height: 90, objectFit: "contain" }} />
          </If>
        </View>
        <Each of={effects()} key={it => it.key}>{item =>
          <PlusOne point={item()} finish={() => effects.update(items => items.filter(it => it.key !== item().key))} />
        }</Each>
      </View>
    </View>
  </If>;
}

export function Clicker(p: { app: AppModel }) {
  const active = MediaActive();
  const covered = MotionCovered();
  return <If when={active() && !mediaHidden() && !covered()}>
    <Each of={p.app.account() ? [p.app.account()!.id] : []} key={user => user}>
      {id => <Counter app={p.app} userId={id()} />}
    </Each>
  </If>;
}
