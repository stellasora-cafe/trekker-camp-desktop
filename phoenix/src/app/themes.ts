// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { signal } from "nsh";

export type ThemeMode = "light" | "dark";
export interface Theme {
  id: string; name: string; base: ThemeMode; author?: string; desc?: string;
  props: Record<string, string>; codeHighlighter?: Record<string, unknown>;
}
export interface ThemePreferences {
  light: string | Theme;
  dark: string | Theme;
  installed: Theme[];
}

// packages/frontend-shared/themes, in getBuiltinThemes() order. The two
// foundation palettes are inherited values, never standalone choices.
export const baseProps = {
  light: {"accent":"#86b300","accentedBg":":alpha<0.15<@accent","love":"#dd2e44","focus":":alpha<0.3<@accent","bg":"#fff","fg":"#5f5f5f","fgHighlighted":":darken<3<@fg","fgOnAccent":"#fff","fgOnWhite":"#333","divider":"rgba(0, 0, 0, 0.1)","indicator":"@accent","panel":":lighten<3<@bg","panelHighlight":":darken<3<@panel","panelHeaderBg":":lighten<3<@panel","panelHeaderFg":"@fg","panelBorder":"\" solid 1px var(--MI_THEME-divider)","windowHeader":":alpha<0.85<@panel","popup":":lighten<3<@panel","shadow":"rgba(0, 0, 0, 0.1)","header":":alpha<0.7<@panel","navBg":"@panel","navFg":"@fg","navActive":"@accent","navIndicator":"@indicator","pageHeaderBg":"@bg","pageHeaderFg":"@fg","link":"#44a4c1","hashtag":"#ff9156","mention":"@accent","mentionMe":"@mention","renote":"#229e82","modalBg":"rgba(0, 0, 0, 0.3)","scrollbarHandle":"rgba(0, 0, 0, 0.2)","scrollbarHandleHover":"rgba(0, 0, 0, 0.4)","dateLabelFg":"@fg","infoBg":"#e5f5ff","infoFg":"#72818a","infoWarnBg":"#fff0db","infoWarnFg":"#8f6e31","folderHeaderBg":"rgba(0, 0, 0, 0.05)","folderHeaderHoverBg":"rgba(0, 0, 0, 0.1)","buttonBg":":darken<5<@panel","buttonHoverBg":":darken<10<@panel","buttonGradateA":"@accent","buttonGradateB":":hue<20<@accent","switchBg":"rgba(0, 0, 0, 0.15)","switchOffBg":"rgba(0, 0, 0, 0.1)","switchOffFg":"@panel","switchOnBg":"@accent","switchOnFg":"@fgOnAccent","inputBorder":"rgba(0, 0, 0, 0.1)","inputBorderHover":"rgba(0, 0, 0, 0.2)","badge":"#31b1ce","messageBg":"@bg","success":"#86b300","error":"#ec4137","warn":"#ecb637","codeString":"#b98710","codeNumber":"#0fbbbb","codeBoolean":"#62b70c","deckBg":":darken<3<@bg","htmlThemeColor":"@bg","bgDecoration":"\" none"},
  dark: {"accent":"#86b300","accentedBg":":alpha<0.15<@accent","love":"#dd2e44","focus":":alpha<0.3<@accent","bg":"#000","fg":"#dadada","fgHighlighted":":lighten<3<@fg","fgOnAccent":"#fff","fgOnWhite":"#333","divider":"rgba(255, 255, 255, 0.1)","indicator":"@accent","panel":":lighten<3<@bg","panelHighlight":":lighten<3<@panel","panelHeaderBg":":lighten<3<@panel","panelHeaderFg":"@fg","panelBorder":"\" solid 1px var(--MI_THEME-divider)","windowHeader":":alpha<0.85<@panel","popup":":lighten<3<@panel","shadow":"rgba(0, 0, 0, 0.3)","header":":alpha<0.7<@panel","navBg":"@panel","navFg":"@fg","navActive":"@accent","navIndicator":"@indicator","pageHeaderBg":"@bg","pageHeaderFg":"@fg","link":"#44a4c1","hashtag":"#ff9156","mention":"@accent","mentionMe":"@mention","renote":"#229e82","modalBg":"rgba(0, 0, 0, 0.5)","scrollbarHandle":"rgba(255, 255, 255, 0.2)","scrollbarHandleHover":"rgba(255, 255, 255, 0.4)","dateLabelFg":"@fg","infoBg":"#253142","infoFg":"#fff","infoWarnBg":"#42321c","infoWarnFg":"#ffbd3e","folderHeaderBg":"rgba(255, 255, 255, 0.05)","folderHeaderHoverBg":"rgba(255, 255, 255, 0.1)","buttonBg":":lighten<5<@panel","buttonHoverBg":":lighten<10<@panel","buttonGradateA":"@accent","buttonGradateB":":hue<20<@accent","switchBg":"rgba(255, 255, 255, 0.15)","switchOffBg":"rgba(255, 255, 255, 0.1)","switchOffFg":":alpha<0.8<@fg","switchOnBg":"@accentedBg","switchOnFg":"@accent","inputBorder":"rgba(255, 255, 255, 0.1)","inputBorderHover":"rgba(255, 255, 255, 0.2)","badge":"#31b1ce","messageBg":"@bg","success":"#86b300","error":"#ec4137","warn":"#ecb637","codeString":"#ffb675","codeNumber":"#cfff9e","codeBoolean":"#c59eff","deckBg":"#000","htmlThemeColor":"@bg","bgDecoration":"\" none"},
};
export const builtins: Theme[] = [
  {"id":"e47c2220-4336-477f-932b-7c327799a962","name":"营地·晴空","author":"旅人营地","desc":"旅人营地默认浅色主题","base":"light","props":{"$teal":"#09a6ad","$tealDeep":"#087f85","$indigo":"#4b5082","$star":"#ffde6d","accent":"$teal","accentedBg":":alpha<0.12<@accent","focus":":alpha<0.35<@accent","love":"#e0556f","bg":"#eef2f8","fg":"$indigo","fgHighlighted":"#2e3366","fgOnAccent":"#fff","fgOnWhite":"$indigo","divider":"rgba(75, 80, 130, 0.12)","indicator":"#f2b300","panel":"#fff","panelHighlight":"#f5f8fc","panelHeaderBg":"@panel","panelHeaderFg":"@fgHighlighted","windowHeader":":alpha<0.85<@panel","popup":"@panel","shadow":"rgba(75, 80, 130, 0.12)","header":":alpha<0.8<@panel","navBg":"#fff","navFg":"#606597","navActive":"@accent","navIndicator":"@indicator","pageHeaderBg":"@bg","pageHeaderFg":"@fgHighlighted","link":"$tealDeep","hashtag":"#a86f00","mention":"$tealDeep","mentionMe":"#d2577a","renote":"#3f7fd0","modalBg":"rgba(43, 48, 92, 0.35)","scrollbarHandle":"rgba(75, 80, 130, 0.3)","scrollbarHandleHover":"rgba(75, 80, 130, 0.5)","dateLabelFg":"@fg","infoBg":"#e3f6f7","infoFg":"#2f6a70","infoWarnBg":"#fff6d6","infoWarnFg":"#86640c","folderHeaderBg":"rgba(75, 80, 130, 0.05)","folderHeaderHoverBg":"rgba(75, 80, 130, 0.1)","buttonBg":"#e9eef6","buttonHoverBg":"#dfe6f1","buttonGradateA":"@accent","buttonGradateB":"#12bcc3","switchBg":"rgba(75, 80, 130, 0.15)","switchOffBg":"rgba(75, 80, 130, 0.12)","switchOffFg":"@panel","switchOnBg":"@accent","switchOnFg":"@fgOnAccent","inputBorder":"rgba(75, 80, 130, 0.18)","inputBorderHover":"rgba(75, 80, 130, 0.32)","badge":"@accent","messageBg":"@bg","success":"#1fa774","error":"#e0485a","warn":"#e9a514","codeString":"#a86f00","codeNumber":"#087f85","codeBoolean":"#5a62b5","deckBg":"#e4e9f2","htmlThemeColor":"@bg","bgDecoration":"\" radial-gradient(circle at 100% 0%, rgba(10, 190, 197, 0.10), transparent 42%), radial-gradient(circle at 0% 100%, rgba(255, 222, 109, 0.14), transparent 38%), linear-gradient(rgba(75, 80, 130, 0.045) 1px, transparent 1px) 0 0 / 32px 32px, linear-gradient(90deg, rgba(75, 80, 130, 0.045) 1px, transparent 1px) 0 0 / 32px 32px"},"codeHighlighter":{"base":"catppuccin-latte"}},
  {"id":"4eea646f-7afa-4645-83e9-83af0333cd37","name":"Mi Light","author":"syuilo","desc":"Default light theme","base":"light","props":{"bg":"#f9f9f9","fg":"#676767","fgOnWhite":"@accent","divider":"#e8e8e8","header":":alpha<0.7<@panel","navBg":"#fff","panel":"#fff","mentionMe":"rgb(0, 179, 70)"}},
  {"id":"6ed80faa-74f0-42c2-98e4-a64d9e138eab","name":"Mi Coffee Light","author":"syuilo","base":"light","props":{"accent":"#9f8989","bg":"#f5f3f3","fg":"#7f6666","fgOnWhite":"@accent","panel":"#fff","divider":"rgba(87, 68, 68, 0.1)","renote":"rgb(160, 172, 125)","link":"rgb(137, 151, 159)","mention":"@accent","mentionMe":"rgb(170, 149, 98)","hashtag":"@accent","error":"#db9184","warn":"#dbc184","success":"#a3c975"}},
  {"id":"0ff48d43-aab3-46e7-ab12-8492110d2e2b","name":"Mi Apricot Light","author":"syuilo","base":"light","props":{"accent":"rgb(234, 154, 82)","bg":"#e6e5e2","fg":"rgb(149, 143, 139)","fgOnWhite":"@accent","panel":"#EEECE8","renote":"@accent","link":"@accent","mention":"@accent","hashtag":"@accent","inputBorder":"rgba(0, 0, 0, 0.1)","inputBorderHover":"rgba(0, 0, 0, 0.2)","infoBg":"rgb(226, 235, 241)"}},
  {"id":"a58a0abb-ff8c-476a-8dec-0ad7837e7e96","name":"Mi Rainy Light","author":"syuilo","base":"light","props":{"accent":"#5db0da","bg":"rgb(246 248 249)","fg":"#636b71","fgOnWhite":"@accent","panel":"#fff","divider":"rgb(230 233 234)","renote":"@accent","link":"@accent","mention":"@accent","hashtag":"@accent"}},
  {"id":"1100673c-f902-4ccd-93aa-7cb88be56178","name":"Mi Botanical Light","author":"ThinaticSystem","base":"light","props":{"accent":"#77b58c","bg":"e2deda","fg":"#3d3d3d","fgHighlighted":"#6bc9a0","fgOnWhite":"@accent","divider":"#cfcfcf","panel":"#ebe7e5","panelHeaderBg":"@panel","header":":alpha<0.7<@panel","navBg":"#ebe7e5","renote":"#229e92","mention":"#da6d35","mentionMe":"#d44c4c","hashtag":"#4cb8d4","link":"@accent","buttonGradateB":":hue<-70<@accent","success":"@accent","error":"#da5635"}},
  {"id":"6128c2a9-5c54-43fe-a47d-17942356470b","name":"Mi Vivid Light","author":"syuilo","base":"light","props":{"bg":"#fafafa","fg":"#444","link":"#ff9400","warn":"#ecb637","badge":"#31b1ce","error":"#ec4137","focus":":alpha<0.3<@accent","navBg":"@panel","navFg":"@fg","panel":"#fff","accent":"#008cff","header":":alpha<0.7<@panel","infoBg":"#e5f5ff","infoFg":"#72818a","renote":"@accent","shadow":"rgba(0, 0, 0, 0.1)","divider":"rgba(0, 0, 0, 0.08)","hashtag":"#92d400","mention":"@accent","modalBg":"rgba(0, 0, 0, 0.3)","success":"#86b300","indicator":"@accent","mentionMe":"@mention","messageBg":"@bg","navActive":"@accent","infoWarnBg":"#fff0db","infoWarnFg":"#8f6e31","dateLabelFg":"@fg","inputBorder":"rgba(0, 0, 0, 0.1)","inputBorderHover":"rgba(0, 0, 0, 0.2)","panelBorder":"\" solid 1px var(--MI_THEME-divider)","navIndicator":"@accent","fgHighlighted":":darken<3<@fg","fgOnWhite":"@accent","panelHeaderBg":":lighten<3<@panel","panelHeaderFg":"@fg","htmlThemeColor":"@bg","panelHighlight":":darken<3<@panel","scrollbarHandle":"rgba(0, 0, 0, 0.2)","scrollbarHandleHover":"rgba(0, 0, 0, 0.4)"}},
  {"id":"ac168876-f737-4074-a3fc-a370c732ef48","name":"Mi Cherry Light","author":"syuilo","base":"light","props":{"accent":"rgb(219, 96, 114)","bg":"rgb(254, 248, 249)","fg":"rgb(152, 13, 26)","fgOnWhite":"@accent","panel":"rgb(255, 255, 255)","renote":"@accent","link":"rgb(156, 187, 5)","mention":"@accent","hashtag":"@accent","divider":"rgba(134, 51, 51, 0.1)","inputBorderHover":"rgb(238, 221, 222)"}},
  {"id":"213273e5-7d20-d5f0-6e36-1b6a4f67115c","name":"Mi Sushi Light","author":"syuilo","base":"light","props":{"accent":"#e36749","bg":"#f0eee9","fg":"#5f5f5f","fgOnWhite":"@accent","renote":"@accent","link":"@accent","mention":"@accent","hashtag":"#229e82"}},
  {"id":"e2c940b5-6e9a-4c03-b738-261c720c426d","base":"light","name":"Mi U0 Light","props":{"bg":"#e7e7eb","fg":"#5f5f5f","X10":":alpha<0.4<@accent","X14":":alpha<0.5<@navBg","X15":":alpha<0<@panel","X16":":alpha<0.7<@panel","X17":":alpha<0.8<@bg","link":"@accent","warn":"#ecb637","badge":"#31b1ce","error":"#ec4137","focus":":alpha<0.3<@accent","navBg":"@panel","navFg":"@fg","panel":":lighten<3<@bg","popup":":lighten<3<@panel","accent":"#478384","header":":alpha<0.7<@panel","infoBg":"#253142","infoFg":"#fff","renote":"@accent","shadow":"rgba(0, 0, 0, 0.3)","divider":"#4646461a","hashtag":"#1f3134","mention":"@accent","modalBg":"rgba(0, 0, 0, 0.5)","success":"#86b300","buttonBg":"#0000000d","switchBg":"rgba(255, 255, 255, 0.15)","indicator":"@accent","mentionMe":"@mention","messageBg":"@bg","navActive":"@accent","accentedBg":":alpha<0.15<@accent","codeNumber":"#cfff9e","codeString":"#ffb675","fgOnAccent":"#fff","fgOnWhite":"@accent","infoWarnBg":"#42321c","infoWarnFg":"#ffbd3e","codeBoolean":"#c59eff","dateLabelFg":"@fg","inputBorder":"rgba(255, 255, 255, 0.1)","panelBorder":"\" solid 1px var(--MI_THEME-divider)","navIndicator":"@indicator","buttonHoverBg":"#0000001a","fgHighlighted":":lighten<3<@fg","panelHeaderBg":":lighten<3<@panel","panelHeaderFg":"@fg","buttonGradateA":"@accent","buttonGradateB":":hue<20<@accent","htmlThemeColor":"@bg","panelHighlight":":lighten<3<@panel","scrollbarHandle":"#74747433","inputBorderHover":"rgba(255, 255, 255, 0.2)","scrollbarHandleHover":"rgba(255, 255, 255, 0.4)"}},
  {"id":"1b7d508f-dcbb-421b-afc8-f5ae5160b752","name":"营地·星夜","author":"旅人营地","desc":"旅人营地默认深色主题","base":"dark","props":{"$teal":"#3cc6cb","$ink":"#14172a","$star":"#e6c977","accent":"$teal","accentedBg":":alpha<0.14<@accent","focus":":alpha<0.4<@accent","love":"#f08a9c","bg":"#181b2b","fg":"#c9cee0","fgHighlighted":"#e8ebf5","fgOnAccent":"$ink","fgOnWhite":"#3d4270","divider":"rgba(200, 210, 235, 0.08)","indicator":"$star","panel":"#1f2336","panelHighlight":"#262b40","panelHeaderBg":"@panel","panelHeaderFg":"@fgHighlighted","windowHeader":":alpha<0.85<@panel","popup":"#252a3e","shadow":"rgba(0, 0, 0, 0.35)","header":":alpha<0.8<@panel","navBg":"#1c2031","navFg":"#a9afc8","navActive":"@accent","navIndicator":"@indicator","pageHeaderBg":"@bg","pageHeaderFg":"@fgHighlighted","link":"#6fd0d4","hashtag":"$star","mention":"@accent","mentionMe":"#f29bb0","renote":"#8fa9e8","modalBg":"rgba(6, 8, 18, 0.6)","scrollbarHandle":"rgba(200, 210, 235, 0.18)","scrollbarHandleHover":"rgba(200, 210, 235, 0.32)","dateLabelFg":"@fg","infoBg":"#1e3040","infoFg":"#cfe0ea","infoWarnBg":"#3a3322","infoWarnFg":"$star","folderHeaderBg":"rgba(200, 210, 235, 0.04)","folderHeaderHoverBg":"rgba(200, 210, 235, 0.08)","buttonBg":"#2a2f45","buttonHoverBg":"#32384f","buttonGradateA":"@accent","buttonGradateB":"#4fc9b8","switchBg":"rgba(200, 210, 235, 0.15)","switchOffBg":"rgba(200, 210, 235, 0.12)","switchOffFg":":alpha<0.8<@fg","switchOnBg":"@accentedBg","switchOnFg":"@accent","inputBorder":"rgba(200, 210, 235, 0.12)","inputBorderHover":"rgba(200, 210, 235, 0.24)","badge":"@accent","messageBg":"@bg","success":"#5fcf9c","error":"#f07b88","warn":"$star","codeString":"$star","codeNumber":"#6fd0d4","codeBoolean":"#b4a9f0","deckBg":"#141724","htmlThemeColor":"@bg","bgDecoration":"\" radial-gradient(circle at 100% 0%, rgba(60, 198, 203, 0.05), transparent 45%), linear-gradient(rgba(200, 210, 235, 0.018) 1px, transparent 1px) 0 0 / 32px 32px, linear-gradient(90deg, rgba(200, 210, 235, 0.018) 1px, transparent 1px) 0 0 / 32px 32px"},"codeHighlighter":{"base":"github-dark-dimmed"}},
  {"id":"8050783a-7f63-445a-b270-36d0f6ba1677","name":"Mi Dark","author":"syuilo","desc":"Default light theme","base":"dark","props":{"bg":"#232323","fg":"rgb(199, 209, 216)","fgHighlighted":"#fff","fgOnWhite":"@accent","divider":"rgba(255, 255, 255, 0.14)","panel":"#2d2d2d","header":":alpha<0.7<@panel","navBg":"#363636","renote":"@accent","mention":"#da6d35","mentionMe":"#d44c4c","hashtag":"#4cb8d4","link":"@accent"}},
  {"id":"c503d768-7c70-4db2-a4e6-08264304bc8d","name":"Mi Persimmon Dark","author":"syuilo","base":"dark","props":{"accent":"rgb(206, 102, 65)","bg":"rgb(31, 33, 31)","fg":"#cdd8c7","fgHighlighted":"#fff","fgOnWhite":"@accent","divider":"rgba(255, 255, 255, 0.14)","panel":"rgb(41, 43, 41)","infoFg":"@fg","infoBg":"#333c3b","navBg":"#141714","renote":"@accent","mention":"@accent","mentionMe":"#de6161","hashtag":"#68bad0","link":"#a1c758","error":"#ce5441","warn":"#d0b868","success":"#a1c758"}},
  {"id":"080a01c5-377d-4fbb-88cc-6bb5d04977ea","base":"dark","name":"Mi Astro Dark","author":"syuilo","props":{"bg":"#232125","fg":"#efdab9","link":"#78b0a0","warn":"#ffd152","badge":"#31b1ce","error":"#ff6652","focus":":alpha<0.3<@accent","navBg":"@panel","navFg":"@fg","panel":"#2a272b","accent":"#81c08b","header":":alpha<0.7<@bg","infoBg":"#253142","infoFg":"#fff","renote":"#659CC8","shadow":"rgba(0, 0, 0, 0.3)","divider":"rgba(255, 255, 255, 0.1)","hashtag":"#ff9156","mention":"#ffd152","modalBg":"rgba(0, 0, 0, 0.5)","success":"#78b07f","indicator":"@accent","mentionMe":"#fb5d38","messageBg":"@bg","navActive":"@accent","infoWarnBg":"#42321c","infoWarnFg":"#ffbd3e","dateLabelFg":"@fg","inputBorder":"rgba(255, 255, 255, 0.1)","inputBorderHover":"rgba(255, 255, 255, 0.2)","panelBorder":"\" solid 1px var(--MI_THEME-divider)","navIndicator":"@accent","buttonGradateA":"@accent","buttonGradateB":":hue<-20<@accent","fgHighlighted":":lighten<3<@fg","panelHeaderBg":":lighten<3<@panel","panelHeaderFg":"@fg","htmlThemeColor":"@bg","fgOnWhite":"@accent","panelHighlight":":lighten<3<@panel","scrollbarHandle":"rgba(255, 255, 255, 0.2)","scrollbarHandleHover":"rgba(255, 255, 255, 0.4)"}},
  {"id":"32a637ef-b47a-4775-bb7b-bacbb823f865","name":"Mi Future Dark","author":"syuilo","base":"dark","props":{"accent":"#63e2b7","bg":"#101014","fg":"#D5D5D6","fgHighlighted":"#fff","fgOnAccent":"#000","fgOnWhite":"@accent","divider":"rgba(255, 255, 255, 0.1)","panel":"#18181c","renote":"@accent","mention":"#f2c97d","mentionMe":"@accent","hashtag":"#70c0e8","link":"#e88080","buttonGradateA":"@accent","buttonGradateB":":saturate<30<:hue<30<@accent"}},
  {"id":"504debaf-4912-6a4c-5059-1db08a76b737","name":"Mi Botanical Dark","author":"syuilo","base":"dark","props":{"accent":"rgb(148, 179, 0)","bg":"rgb(37, 38, 36)","fg":"rgb(216, 212, 199)","fgHighlighted":"#fff","fgOnWhite":"@accent","divider":"rgba(255, 255, 255, 0.14)","panel":"rgb(47, 47, 44)","header":":alpha<0.7<@panel","navBg":"#363636","renote":"@accent","mention":"rgb(212, 153, 76)","mentionMe":"rgb(212, 210, 76)","hashtag":"#5bcbb0","link":"@accent","success":"@accent","warn":"rgb(255, 213, 82)","error":"rgb(255, 105, 82)"}},
  {"id":"02816013-8107-440f-877e-865083ffe194","name":"Mi Green+Lime Dark","author":"syuilo","base":"dark","props":{"accent":"#b4e900","bg":"#0C1210","fg":"#dee7e4","fgHighlighted":"#fff","fgOnAccent":"#192320","fgOnWhite":"@accent","divider":"#e7fffb24","panel":"#192320","popup":"#293330","renote":"@accent","mentionMe":"#ffaa00","link":"#24d7ce"}},
  {"id":"dc489603-27b5-424a-9b25-1ff6aec9824a","name":"Mi Green+Orange Dark","author":"syuilo","base":"dark","props":{"accent":"#e97f00","bg":"#0C1210","fg":"#dee7e4","fgHighlighted":"#fff","fgOnAccent":"#192320","fgOnWhite":"@accent","divider":"#e7fffb24","panel":"#192320","popup":"#293330","renote":"@accent","mentionMe":"#b4e900","link":"#24d7ce"}},
  {"id":"679b3b87-a4e9-4789-8696-b56c15cc33b0","name":"Mi Cherry Dark","author":"syuilo","base":"dark","props":{"accent":"rgb(255, 89, 117)","bg":"rgb(28, 28, 37)","fg":"rgb(236, 239, 244)","fgOnWhite":"@accent","panel":"rgb(35, 35, 47)","renote":"@accent","link":"@accent","mention":"@accent","hashtag":"@accent","divider":"rgb(63, 63, 80)"}},
  {"id":"66e7e5a9-cd43-42cd-837d-12f47841fa34","name":"Mi Ice Dark","author":"syuilo","base":"dark","props":{"accent":"#47BFE8","fgOnWhite":"@accent","bg":"#212526"}},
  {"id":"7a5bc13b-df8f-4d44-8e94-4452f0c634bb","base":"dark","name":"Mi U0 Dark","props":{"bg":"#172426","fg":"#dadada","X10":":alpha<0.4<@accent","X14":":alpha<0.5<@navBg","X15":":alpha<0<@panel","X16":":alpha<0.7<@panel","X17":":alpha<0.8<@bg","link":"@accent","warn":"#ecb637","badge":"#31b1ce","error":"#ec4137","focus":":alpha<0.3<@accent","navBg":"@panel","navFg":"@fg","panel":":lighten<3<@bg","popup":":lighten<3<@panel","accent":"#00a497","header":":alpha<0.7<@panel","infoBg":"#253142","infoFg":"#fff","renote":"@accent","shadow":"rgba(0, 0, 0, 0.3)","divider":"rgba(255, 255, 255, 0.1)","hashtag":"#e6b422","mention":"@accent","modalBg":"rgba(0, 0, 0, 0.5)","success":"#86b300","switchBg":"rgba(255, 255, 255, 0.15)","indicator":"@accent","mentionMe":"@mention","messageBg":"@bg","navActive":"@accent","accentedBg":":alpha<0.15<@accent","codeNumber":"#cfff9e","codeString":"#ffb675","fgOnAccent":"#fff","fgOnWhite":"@accent","infoWarnBg":"#42321c","infoWarnFg":"#ffbd3e","codeBoolean":"#c59eff","dateLabelFg":"@fg","inputBorder":"rgba(255, 255, 255, 0.1)","panelBorder":"\" solid 1px var(--MI_THEME-divider)","navIndicator":"@indicator","fgHighlighted":":lighten<3<@fg","panelHeaderBg":":lighten<3<@panel","panelHeaderFg":"@fg","buttonGradateA":"@accent","buttonGradateB":":hue<20<@accent","htmlThemeColor":"@bg","panelHighlight":":lighten<3<@panel","scrollbarHandle":"rgba(255, 255, 255, 0.2)","inputBorderHover":"rgba(255, 255, 255, 0.2)","scrollbarHandleHover":"rgba(255, 255, 255, 0.4)","deckBg":"#142022"}},
];
const builtinById = new Map(builtins.map(theme => [theme.id, theme]));
export const defaultThemes = { light: builtins[0], dark: builtins.find(theme => theme.base === "dark")! };
export const themePreview = signal<Theme>();

export function selectedTheme(prefs: ThemePreferences | undefined, mode: ThemeMode) {
  const current = prefs?.[mode];
  if (!current) return defaultThemes[mode];
  return typeof current === "string" ?
    builtinById.get(current) ?? prefs?.installed.find(theme => theme.id === current) ?? defaultThemes[mode] : current;
}
export function selectTheme(prefs: ThemePreferences, theme: Theme) {
  const saved = builtinById.get(theme.id) === theme || prefs.installed.includes(theme);
  return { ...prefs, [theme.base]: saved ? theme.id : theme };
}

export function uninstallTheme(prefs: ThemePreferences, theme: Theme): ThemePreferences {
  // Web keeps a separate copy of the selected theme when its entry is removed.
  const selected = prefs[theme.base] === theme.id ? { ...prefs, [theme.base]: theme } : prefs;
  return { ...selected, installed: prefs.installed.filter(item => item.id !== theme.id) };
}

export function themePreferences(value: unknown): ThemePreferences {
  const data = value as Partial<ThemePreferences> | null;
  const installed: Theme[] = [];
  const seen = new Set(builtinById.keys());
  if (Array.isArray(data?.installed)) {
    for (const item of data.installed) {
      const theme = readTheme(item);
      if (!theme || seen.has(theme.id)) continue;
      installed.push(theme);
      seen.add(theme.id);
    }
  }
  function selection(mode: ThemeMode) {
    const value = data?.[mode];
    if (typeof value === "string") {
      const theme = builtinById.get(value) ?? installed.find(item => item.id === value);
      if (theme?.base === mode) return value;
    } else if (value) {
      const theme = readTheme(value);
      if (theme?.base === mode) return theme;
    }
    return defaultThemes[mode].id;
  }
  return { installed, light: selection("light"), dark: selection("dark") };
}

// Web theme values support literal colors, references and five transformations.
// The renderer consumes validated colors only. Raw CSS properties have no host.
type Rgba = [number, number, number, number];
const clamp = (n: number, high = 1) => Math.max(0, Math.min(high, n));
const invalid = (): never => { throw Error("主题格式错误"); };
function hsl(h: number, s: number, l: number, a: number): Rgba {
  const hue = ((h % 360) + 360) % 360 / 360;
  const sat = Math.floor(clamp(s) * 100 * 100) / 10000;
  const light = Math.floor(clamp(l) * 100 * 100) / 10000;
  const high = light + sat * Math.min(light, 1 - light);
  const low = 2 * light - high;
  const channel = (v: number) => {
    const f = v < 0 ? v + 1 : v > 1 ? v - 1 : v;
    return 255 * (low + (high - low) * clamp(Math.min(6 * f, 4 - 6 * f)));
  };
  return [channel(hue + 1/3), channel(hue), channel(hue - 1/3), a];
}
function transform(color: Rgba, op: string, v: number): Rgba {
  const [red, green, blue, a] = color;
  if (op === "alpha") return [red, green, blue, clamp(v)];
  const r = red / 255, g = green / 255, b = blue / 255;
  const top = Math.max(r, g, b), bottom = Math.min(r, g, b);
  const range = top - bottom;
  const l = (top + bottom) / 2;
  const s = !range ? 0 : range / (l > 0.5 ? 2 - top - bottom : top + bottom);
  const h = !range ? 0 : 60 * (top === r ? (g - b) / range + (g < b ? 6 : 0) :
    top === g ? (b - r) / range + 2 : (r - g) / range + 4);
  if (op === "lighten" || op === "darken") return hsl(h, s, l + (op === "lighten" ? v : -v) / 100, a);
  if (op === "hue") return hsl(h + v, s, l, a);
  if (op === "saturate") return hsl(h, s + v / 100, l, a);
  return invalid();
}

const named: Record<string, string> = {
  white: "fff", black: "000", red: "f00", green: "008000", blue: "00f", yellow: "ff0", silver: "c0c0c0",
  cyan: "0ff", aqua: "0ff", magenta: "f0f", fuchsia: "f0f", gray: "808080", grey: "808080", orange: "ffa500",
  teal: "008080", navy: "000080", lime: "0f0", olive: "808000", maroon: "800000", purple: "800080", transparent: "0000",
};
function literal(input: string): Rgba {
  const text = input.trim().toLowerCase();
  let hex = Object.hasOwn(named, text) ? named[text] : text.replace(/^#/, "");
  if (/^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(hex)) {
    if (hex.length < 5) hex = [...hex].map(n => n + n).join("");
    const c = (i: number) => parseInt(hex.slice(i, i + 2), 16);
    return [c(0), c(2), c(4), hex.length === 8 ? c(6) / 255 : 1];
  }
  const match = /^(rgba?|hsla?)\(([-+0-9.,%/\s]+)\)$/.exec(text);
  if (!match) return invalid();
  const parts = match[2].trim().split(/[,/\s]+/);
  if (parts.length < 3 || parts.length > 4 || parts.some(part => !Number.isFinite(Number(part.replace(/%$/, ""))))) return invalid();
  const n = (i: number, max = 1) => clamp(parseFloat(parts[i]) * (parts[i].endsWith("%") ? max / 100 : 1), max);
  const a = parts.length === 4 ? n(3) : 1;
  return match[1].startsWith("hsl") ? hsl(parseFloat(parts[0]), n(1), n(2), a) : [n(0, 255), n(1, 255), n(2, 255), a];
}

function css(color: Rgba) {
  const [r, g, b, a] = color;
  const channels = [r, g, b].map(value => Math.round(clamp(value, 255)));
  return a === 1 ? "#" + channels.map(n => n.toString(16).padStart(2, "0")).join("") :
    "rgba(" + channels.join(",") + "," + Math.round(a * 100) / 100 + ")";
}
function compile(theme: Theme) {
  const props: Record<string, string> = { ...baseProps[theme.base], ...theme.props };
  function resolve(value: string, depth = 0): Rgba {
    if (!value) return invalid();
    if (value.startsWith("@") || value.startsWith("$")) {
      const key = value[0] === "$" ? value : value.slice(1);
      if (depth >= 8 || !Object.hasOwn(props, key)) return invalid();
      return resolve(props[key], depth + 1);
    }
    if (value.startsWith(":")) {
      const parts = /^:([a-z]+)<([-+.0-9]+)<(.+)$/.exec(value);
      if (depth >= 8 || !parts || !Number.isFinite(Number(parts[2]))) return invalid();
      return transform(resolve(parts[3], depth + 1), parts[1], Number(parts[2]));
    }
    return literal(value);
  }
  const palette: Record<string, string> = {};
  for (const key of Object.keys(baseProps.light)) {
    if (key === "panelBorder" || key === "bgDecoration") continue;
    palette[key] = css(resolve(props[key]));
  }
  const accent = resolve(props.accent);
  const day = theme.id === defaultThemes.light.id;
  const night = theme.id === defaultThemes.dark.id;
  return {
    accent: palette.accent, accentStart: palette.buttonGradateA, accentEnd: palette.buttonGradateB,
    accentHover: css(transform(accent, "lighten", 5)), accentPressed: css(transform(accent, "darken", 5)),
    tinted: palette.accentedBg, focus: palette.focus, bg: palette.bg, fg: palette.fg, title: palette.fgHighlighted,
    onAccent: palette.fgOnAccent, love: palette.love, divider: palette.divider, indicator: palette.indicator,
    panel: palette.panel, highlight: palette.panelHighlight, popup: palette.popup, shadow: palette.shadow, modal: palette.modalBg,
    nav: palette.navBg, navText: palette.navFg, link: palette.link, hashtag: palette.hashtag, mention: palette.mention,
    mentionMe: palette.mentionMe, renote: palette.renote, info: palette.infoFg, infoBg: palette.infoBg,
    warning: palette.infoWarnFg, warningBg: palette.infoWarnBg, button: palette.buttonBg, buttonHover: palette.buttonHoverBg,
    border: palette.inputBorder, borderHover: palette.inputBorderHover, success: palette.success, error: palette.error, warn: palette.warn,
    header: palette.pageHeaderBg, scrollbar: palette.scrollbarHandle, trekkerLight: day,
    grid: day ? "rgba(75,80,130,0.045)" : night ? "rgba(200,210,235,0.018)" : "transparent",
    glow: day ? "rgba(10,190,197,0.10)" : night ? "rgba(60,198,203,0.05)" : "transparent",
  };
}
export type Palette = ReturnType<typeof compile>;
const palettes = new WeakMap<Theme, Palette>();
export function themeColors(theme: Theme): Palette {
  const known = palettes.get(theme);
  if (known) return known;
  const palette = compile(theme);
  palettes.set(theme, palette);
  return palette;
}

// Only data enters the theme compiler. Normalize the syntax used by exported
// JSON5 themes before JSON.parse: comments, quoted strings, keys and commas.
function parseData(source: string): unknown {
  try { return JSON.parse(source); } catch {}
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i++];
    if (ch === "/" && source[i] === "/") {
      while (i < source.length && !/[\r\n]/.test(source[i])) i++;
    } else if (ch === "/" && source[i] === "*") {
      const end = source.indexOf("*/", i + 1);
      if (end < 0) return invalid();
      i = end + 2;
    } else if (ch === "'" || ch === '"') {
      let text = "";
      while (i < source.length && source[i] !== ch) {
        const c = source[i++];
        if (c === "\\") {
          const next = source[i++];
          if (next === "'") text += next;
          else if (next === "x") {
            const hex = source.slice(i, i + 2);
            if (!/^[a-f0-9]{2}$/i.test(hex)) return invalid();
            text += "\\u00" + hex;
            i += 2;
          } else text += "\\" + next;
        } else text += c === '"' ? '\\"' : c;
      }
      if (source[i++] !== ch) return invalid();
      out += '"' + text + '"';
    } else if (/[A-Za-z_$]/.test(ch)) {
      const start = i - 1;
      while (i < source.length && /[\w$]/.test(source[i])) i++;
      const token = source.slice(start, i);
      const name = /^\s*:/.test(source.slice(i));
      if (!name && !/^(true|false|null)$/.test(token)) return invalid();
      out += name ? JSON.stringify(token) : token;
    } else if (ch === "}" || ch === "]") out = out.replace(/,\s*$/, "") + ch;
    else out += ch;
  }
  return JSON.parse(out);
}

function readTheme(value: unknown): Theme | undefined {
  const theme = value as Partial<Theme>;
  if (!theme || typeof theme.id !== "string" || !theme.id || typeof theme.name !== "string" || !theme.name ||
    (theme.base !== "light" && theme.base !== "dark") || !theme.props || typeof theme.props !== "object" ||
    Array.isArray(theme.props) || Object.values(theme.props).some(v => typeof v !== "string")) return;
  const result: Theme = {
    id: theme.id, name: theme.name, base: theme.base, props: theme.props,
    ...(typeof theme.author === "string" ? { author: theme.author } : {}),
    ...(typeof theme.desc === "string" ? { desc: theme.desc } : {}),
    ...(theme.codeHighlighter && typeof theme.codeHighlighter === "object" ? { codeHighlighter: theme.codeHighlighter } : {}),
  };
  try { themeColors(result); } catch { return; }
  return result;
}
export function parseTheme(source: string | undefined | null): Theme | undefined {
  if (!source || source.length > 262144) return;
  try { return readTheme(parseData(source)); } catch { return; }
}
export function installTheme(prefs: ThemePreferences, theme: Theme): ThemePreferences {
  if (builtinById.has(theme.id) || prefs.installed.some(item => item.id === theme.id)) throw Error("此主题已经安装");
  return { ...prefs, installed: [...prefs.installed, theme] };
}
