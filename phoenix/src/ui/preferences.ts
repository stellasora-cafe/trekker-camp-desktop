// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { context, reduceMotion as systemMotion, type Accessor } from "nsh";
import type { InterfaceSettings } from "../app/interface";

export interface PreferenceQuestion { id: "reveal-sensitive" | "confirm-reaction"; text: string; confirm(): void }
export const Ask = context<(question: PreferenceQuestion) => void>(question => question.confirm());
export const Preferences = context<Accessor<InterfaceSettings> | undefined>(undefined);
export function mediaPreferences() {
  const prefs = Preferences();
  const ask = Ask();
  function hiddenByDefault(sensitive: boolean) {
    const mode = prefs?.().nsfw;
    return mode === "force" || (sensitive && mode !== "ignore");
  }
  function revealMedia(sensitive: boolean, confirm: () => void) {
    if (sensitive && prefs?.().confirmWhenRevealingSensitiveMedia) {
      ask({ id: "reveal-sensitive", text: "这是敏感内容。是否显示？", confirm });
    } else confirm();
  }
  return { prefs, hiddenByDefault, revealMedia };
}
export const reduceMotion = () => systemMotion() || Preferences()?.().animation === false;
export const reduceMfm = () => systemMotion() || Preferences()?.().animatedMfm === false;
export const blurEffect = (px: number) => Preferences()?.().useBlurEffect === false ? "none" : "blur(" + px + "px)";
