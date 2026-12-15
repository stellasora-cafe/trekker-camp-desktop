// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import {
  Animated, Canvas, cleanup, createAnimatedValue, effect, lifecycle, Path2D, ShaderEffect, shadersAvailable, signal, Text, View,
  type AnimatedNode, type CompositeAnimation, type JSX, type TextStyle, type ViewStyle,
} from "nsh";
import { reduceMfm as reduceMotion } from "./preferences";
import { flag, inlineDecoration, seconds, trackAnimation, type MfmFunction } from "./mfm";
import { MediaActive, mediaHidden, MotionCovered } from "./media";

type Props = {
  fn: MfmFunction;
  copy: string;
  decorative?: boolean;
  style: TextStyle;
  children?: JSX.Element;
};

const rainbow = ["#ff0000", "#ffa500", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff"];
const stops = [-1, 0, 0.17, 0.33, 0.5, 0.67, 0.83, 1];

// Apply the Web hue rotation to the whole subtree, including emoji and
// individually colored children. Only the phase crosses into the shader.
const rainbowShader = `
fn shade(uv: vec2f) -> vec4f {
  let source = sample_content(uv);
  if (nsh.progress < 0.5) { return source; }
  let angle = 6.28318530718 * (nsh.progress * 2.0 - 1.0);
  let c = cos(angle);
  let s = sin(angle);
  let rgb = source.rgb;
  let gray = dot(rgb, vec3f(0.213, 0.715, 0.072));
  let turn = vec3f(
    dot(rgb, vec3f(-0.213, -0.715, 0.928)),
    dot(rgb, vec3f(0.143, 0.140, -0.283)),
    dot(rgb, vec3f(-0.787, 0.715, 0.072))
  );
  let rotated = vec3f(gray) + (rgb - vec3f(gray)) * c + turn * s;
  let contrast = clamp((rotated - vec3f(0.5)) * 1.5 + vec3f(0.5), vec3f(0.0), vec3f(1.0));
  let luma = dot(contrast, vec3f(0.213, 0.715, 0.072));
  return vec4f(clamp(mix(vec3f(luma), contrast, 1.5), vec3f(0.0), vec3f(1.0)), source.a);
}`;

const staticRainbowShader = `
fn shade(uv: vec2f) -> vec4f {
  let t = clamp(uv.x, 0.0, 1.0) * 6.0;
  let red = clamp(3.0 - t, 0.0, 1.0) + clamp(t - 5.0, 0.0, 1.0);
  let green = min(clamp(min(t * 0.65, t * 0.35 + 0.3), 0.0, 1.0), clamp(5.0 - t, 0.0, 1.0));
  let blue = clamp(t - 3.0, 0.0, 1.0);
  return vec4f(red, green, blue, sample_content(uv).a);
}`;

export function motionDuration(f: MfmFunction) {
  const fallback = f.name === "spin" ? 1500 : f.name === "jump" || f.name === "bounce" ? 750 :
    f.name === "twitch" || f.name === "shake" ? 500 : 1000;
  return seconds(f, "speed", fallback);
}

/** One native clock per function. A negative CSS delay starts partway
 * through an iteration; alternate spins repeat a two-iteration triangle. */
function play(f: MfmFunction) {
  const covered = MotionCovered();
  const delayMs = seconds(f, "delay", 0);
  const reverse = f.name === "spin" && flag(f, "left");
  const alternate = f.name === "spin" && !reverse && flag(f, "alternate");
  const period = motionDuration(f) * (alternate ? 2 : 1);
  const start = delayMs >= 0 ? 0 : (-delayMs % period) / period;
  // NSH keyframes fill backwards. Web jitter and rainbow have non-neutral
  // first frames and no backwards fill. Keep the same native channel at
  // -1 until its sequence starts, even when the composer covers the wait.
  const wait = delayMs > 0 && (f.name === "twitch" || f.name === "shake" || f.name === "rainbow");
  const clock = createAnimatedValue(wait ? -1 : start);
  let delay = Math.max(0, delayMs);
  let paused: ReturnType<typeof clock.stop> | undefined;
  effect(() => {
    if (covered()) return;
    trackAnimation();
    let current = true;
    let started: number | undefined;
    let sequence: CompositeAnimation | undefined;
    const resume = (offset: number) => {
      if (!current) return;
      paused = undefined;
      started = performance.now();
      const timing = { duration: period, easing: "linear", iterations: "infinite" } as const;
      if (wait && delay > 0) {
        sequence = Animated.sequence([Animated.delay(delay), Animated.keyframes(clock, { ...timing, keyframes: [0, 1] })]);
        void sequence.start();
      } else {
        void clock.keyframes([offset, offset + 1], { ...timing, delay });
      }
    };
    // Preserve the actual native phase, including negative delays and alternate
    // spins. An old resume must not restart a detached or re-covered card.
    if (paused) void paused.then(({ value }) => resume(value % 1));
    else resume(start);
    return () => {
      current = false;
      if (started === undefined) return;
      delay = Math.max(0, delay - (performance.now() - started));
      sequence?.stop();
      paused = clock.stop();
    };
  });
  const phase = clock.mod(1);
  if (wait) return phase.add(clock.interpolate({ inputRange: [-1, 0], outputRange: [-1, 0] }));
  if (reverse) return phase.mul(-1).add(1);
  if (alternate) return phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 0] });
  return phase;
}

const jitter = [-1, ...Array.from({ length: 21 }, (_, i) => i / 20)];
function transform(f: MfmFunction, phase: AnimatedNode): ViewStyle {
  const channel = (outputRange: number[], inputRange = jitter) =>
    inputRange === jitter ? phase.interpolate({ inputRange, outputRange: [0, ...outputRange], easing: "ease" }) :
      phase.interpolate({ inputRange, outputRange, easing: "linear" });
  const quarters = [0, 0.25, 0.5, 0.75, 1];
  switch (f.name) {
    case "spin": {
      const angle = phase.mul(360);
      if (flag(f, "x")) return { transform: [{ perspective: 128 }, { rotateX: angle }] };
      if (flag(f, "y")) return { transform: [{ perspective: 128 }, { rotateY: angle }] };
      return { rotate: angle };
    }
    case "tada": {
      const offsets = [0, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 1];
      return {
        scale: channel([1, 0.91, 0.91, 1.09, 1.09, 1.09, 1.09, 1], offsets),
        rotate: channel([0, -2, -2, 2, -2, 2, -2, 0], offsets),
      };
    }
    case "jelly": {
      const offsets = [0, 0.3, 0.4, 0.5, 0.65, 0.75, 1];
      return { scale: [
        channel([1, 1.25, 0.75, 1.15, 0.95, 1.05, 1], offsets),
        channel([1, 0.75, 1.25, 0.85, 1.05, 0.95, 1], offsets),
      ] };
    }
    case "jump":
      return { translate: [0, channel([0, -16, 0, -8, 0], quarters)] };
    case "bounce":
      return {
        transformOrigin: "center bottom",
        translate: [0, channel([0, -16, 0, 0, 0], quarters)],
        scale: [channel([1, 1, 1, 1.5, 1], quarters), channel([1, 1, 1, 0.75, 1], quarters)],
      };
    case "twitch":
      return { translate: [
        channel([7,-3,-7,0,-8,-4,-4,-8,4,-3,2,-7,-2,3,6,-7,-7,9,-3,-10,-2]),
        channel([-2,1,-1,-1,6,-3,-6,-8,6,1,-10,0,4,-8,7,-2,-8,3,-2,2,-6]),
      ] };
    case "shake":
      return {
        translate: [
          channel([-3,0,1,1,-2,-1,-1,2,-2,0,1,0,1,0,-1,0,-2,1,1,-2,2]),
          channel([-1,-1,-3,1,1,-2,2,1,-3,-1,2,-3,-1,-1,-3,-2,-1,-3,0,0,1]),
        ],
        rotate: channel([-8,-10,0,11,1,-2,-3,6,-9,-12,10,8,8,-7,6,4,3,-10,3,-3,2]),
      };
    default: return {};
  }
}

// MkSparkle’s 64 × 64 path and weighted palette.
const spark = new Path2D("M29.427,2.011C29.721,0.83 30.782,0 32,0C33.218,0 34.279,0.83 34.573,2.011L39.455,21.646C39.629,22.347 39.991,22.987 40.502,23.498C41.013,24.009 41.653,24.371 42.354,24.545L61.989,29.427C63.17,29.721 64,30.782 64,32C64,33.218 63.17,34.279 61.989,34.573L42.354,39.455C41.653,39.629 41.013,39.991 40.502,40.502C39.991,41.013 39.629,41.653 39.455,42.354L34.573,61.989C34.279,63.17 33.218,64 32,64C30.782,64 29.721,63.17 29.427,61.989L24.545,42.354C24.371,41.653 24.009,41.013 23.498,40.502C22.987,39.991 22.347,39.629 21.646,39.455L2.011,34.573C0.83,34.279 0,33.218 0,32C0,30.782 0.83,29.721 2.011,29.427L21.646,24.545C22.347,24.371 22.987,24.009 23.498,23.498C24.009,22.987 24.371,22.347 24.545,21.646L29.427,2.011Z");
const colors = ["#ff1493", "#00ffff", "#ffe202", "#ffe202", "#ffe202"];

// The Web renderer couples size and lifetime and draws a fresh position
// and color for each particle, starting with one on mount.
export function sparkleParticle(random = Math.random) {
  const x = random();
  const y = random();
  const factor = random();
  return {
    x, y, size: 0.2 + factor * 0.3, duration: 1000 + factor * 1000,
    color: colors[Math.floor(random() * colors.length)],
    next: 500 + random() * 500,
  };
}

function Sparkles() {
  trackAnimation();
  // The shortest interval is 500 ms and the longest lifetime is 2 s.
  // Each channel finishes at zero scale before its next use.
  const slots = Array.from({ length: 4 }, () => {
    const phase = createAnimatedValue(0);
    return {
      phase, particle: signal<ReturnType<typeof sparkleParticle> | undefined>(undefined),
      angle: phase.mul(2 * Math.PI),
      scale: phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 0], easing: "linear" }),
    };
  });
  let index = 0;
  let timer: ReturnType<typeof setTimeout>;
  function spawn() {
    const slot = slots[index];
    index = (index + 1) % slots.length;
    const particle = sparkleParticle();
    slot.phase.set(0);
    slot.particle.set(particle);
    void slot.phase.keyframes([0, 1], { duration: particle.duration, easing: "linear" });
    timer = setTimeout(spawn, particle.next);
  }
  spawn();
  cleanup(() => {
    clearTimeout(timer);
    for (const slot of slots) void slot.phase.stop();
  });

  return (
    <Canvas accessibilityElementsHidden style={{
      position: "absolute", pointerEvents: "none", top: -32, left: -32, right: -32, bottom: -32,
    }} draw={(cx, size) => {
      for (const slot of slots) {
        const particle = slot.particle();
        if (!particle) continue;
        cx.save();
        cx.translate(32 + particle.x * (size.width - 64), 32 + particle.y * (size.height - 64));
        cx.rotate(slot.angle);
        cx.scale(slot.scale, slot.scale);
        cx.scale(particle.size, particle.size);
        cx.translate(-32, -32);
        cx.fillStyle = particle.color;
        cx.fill(spark);
        cx.restore();
      }
    }} />
  );
}

function AnimatedBox(p: Props) {
  const phase = play(p.fn);
  if (p.fn.name === "rainbow") {
    const original = typeof p.style.color === "string" ? p.style.color : "#000000";
    return (
      <If when={shadersAvailable()} else={
        <Text {...inlineDecoration} style={[p.style, { color: phase.interpolate({ inputRange: stops, outputRange: [original, ...rainbow] }) }]}>{p.children}</Text>
      }>
        <ShaderEffect progress={phase.interpolate({ inputRange: [-1, 1], outputRange: [0, 1] })} source={rainbowShader}>
          <Text {...inlineDecoration} style={p.style}>{p.children}</Text>
        </ShaderEffect>
      </If>
    );
  }
  return (
    <View style={transform(p.fn, phase)}>
      <Text {...inlineDecoration} style={p.style}>{p.children}</Text>
    </View>
  );
}

function StillBox(p: Props) {
  if (p.fn.name === "rainbow") {
    return (
      <If when={shadersAvailable()} else={<Text {...inlineDecoration} style={[p.style, { color: "#d444aa" }]}>{p.children}</Text>}>
        <ShaderEffect source={staticRainbowShader}><Text {...inlineDecoration} style={p.style}>{p.children}</Text></ShaderEffect>
      </If>
    );
  }
  return <Text {...inlineDecoration} style={p.style}>{p.children}</Text>;
}

export function MfmMotion(p: Props) {
  const active = MediaActive();
  const enabled = () => active() && !mediaHidden() && lifecycle() !== "background" && !reduceMotion();
  const style: ViewStyle = { userSelect: "none", verticalAlign: "text-bottom", maxWidth: "100%" };
  if (p.fn.name === "sparkle") {
    const covered = MotionCovered();
    return (
      <View copyText={p.copy} accessibilityElementsHidden={p.decorative} style={style}>
        <Text {...inlineDecoration} style={p.style}>{p.children}</Text>
        <If when={enabled() && !covered()}><Sparkles /></If>
      </View>
    );
  }
  return (
    <View copyText={p.copy} accessibilityElementsHidden={p.decorative} style={style}>
      <If when={enabled() && motionDuration(p.fn) > 0} else={<StillBox {...p} />}>
        <AnimatedBox {...p} />
      </If>
    </View>
  );
}
