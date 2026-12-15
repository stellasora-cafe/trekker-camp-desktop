// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { computed, signal, Text, View, type TextStyle } from "nsh";
import { EmojiMute } from "./emojiMute";
import { ManagedImage } from "./ManagedImage";
import { asset, center, type } from "./theme";

// Simple symbols such as the heart reaction can arrive without VS16. Use
// QuickJS's Unicode sequence data only for compound flags and joined emoji.
let sequences: RegExp | undefined;
function isEmoji(code: string) {
  if (!code || code.length > 64 || !/^\p{Emoji}/u.test(code)) return false;
  if (/^[#*0-9]\ufe0f?\u20e3$/u.test(code)) return true;
  if (/^\p{Emoji}\ufe0f?$/u.test(code)) return !/^\p{Emoji_Component}/u.test(code);
  if (/^\p{Emoji_Modifier_Base}\p{Emoji_Modifier}$/u.test(code)) return true;
  sequences ??= new RegExp("^\\p{RGI_Emoji}$", "v");
  return sequences.test(code);
}

/** Match the Web client's char2twemojiFilePath, including VS16 inside ZWJ sequences. */
export function twemojiSource(code: string, origin: string) {
  if (!isEmoji(code)) return undefined;
  const normalized = code.includes("\u200d") ? code : code.replace(/\ufe0f/g, "");
  const path = Array.from(normalized, c => c.codePointAt(0)!.toString(16)).join("-");
  return origin + "/twemoji/" + path + ".svg";
}

export function UnicodeEmoji(p: { code: string; origin: string; size: number; style?: TextStyle; ignoreMuted?: boolean; inline?: boolean }) {
  const mute = EmojiMute();
  const muted = () => !p.ignoreMuted && mute?.has(p.code);
  const failed = signal("");
  const src = computed(() => {
    if (muted()) return asset(p.origin + "/client-assets/unknown.png");
    const path = twemojiSource(p.code, p.origin);
    return path ? asset(path) : "";
  });
  return (
    <If when={!!src() && src() !== failed()} else={
      <If when={muted()} else={<Text accessibilityElementsHidden={p.inline} style={p.style ?? type(p.size)}>{p.code}</Text>}>
        <View accessibilityLabel={p.code} copyText={p.code} accessibilityElementsHidden={p.inline}
          style={[center, { width: p.size * 1.25, height: p.size * 1.25, verticalAlign: "text-bottom", userSelect: "none" }]}>
          <Text style={p.style ?? type(p.size)}>?</Text>
        </View>
      </If>
    }>
      <ManagedImage src={src()} accessibilityLabel={p.code} copyText={p.code} accessibilityElementsHidden={p.inline}
        onError={() => failed.set(src())} fadeDuration={0}
        style={{ width: p.size * 1.25, height: p.size * 1.25, verticalAlign: "text-bottom", objectFit: "contain" }} />
    </If>
  );
}
