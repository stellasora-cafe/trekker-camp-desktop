// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, signal, Scroll, Text, View } from "nsh";
import { DatePicker, Dialog, Slider } from "nsh/base";
import type { Audience, Decoration, Installed, SettingsData } from "../camp/accountSettings";
import { Avatar } from "../ui/Avatar";
import { Button, Empty, MenuAction, RemoteImage, Switch, Tool } from "../ui/control";
import { Popup } from "../ui/Popup";
import { RichText } from "../ui/RichText";
import { center, colors, fill, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { Choice, dataset, Entry, Feature, Folder, Group, SettingSwitch, Status, type Section } from "./AccountSettingsControls";

// Language metadata from packages/frontend/src/utility/langmap.ts, in Web menu order.
const languages = {
  "ach": "Lwo", "ady": "Адыгэбзэ", "af": "Afrikaans", "af-NA": "Afrikaans (Namibia)",
  "af-ZA": "Afrikaans (South Africa)", "ak": "Tɕɥi", "ar": "العربية", "ar-AR": "العربية",
  "ar-MA": "العربية", "ar-SA": "العربية (السعودية)", "ay-BO": "Aymar aru", "az": "Azərbaycan dili",
  "az-AZ": "Azərbaycan dili", "be-BY": "Беларуская", "bg": "Български", "bg-BG": "Български",
  "bn": "বাংলা", "bn-IN": "বাংলা (ভারত)", "bn-BD": "বাংলা(বাংলাদেশ)", "br": "Brezhoneg",
  "bs-BA": "Bosanski", "ca": "Català", "ca-ES": "Català", "cak": "Maya Kaqchikel",
  "ck-US": "ᏣᎳᎩ (tsalagi)", "cs": "Čeština", "cs-CZ": "Čeština", "cy": "Cymraeg",
  "cy-GB": "Cymraeg", "da": "Dansk", "da-DK": "Dansk", "de": "Deutsch",
  "de-AT": "Deutsch (Österreich)", "de-DE": "Deutsch (Deutschland)", "de-CH": "Deutsch (Schweiz)", "dsb": "Dolnoserbšćina",
  "el": "Ελληνικά", "el-GR": "Ελληνικά", "en": "English", "en-GB": "English (UK)",
  "en-AU": "English (Australia)", "en-CA": "English (Canada)", "en-IE": "English (Ireland)", "en-IN": "English (India)",
  "en-PI": "English (Pirate)", "en-SG": "English (Singapore)", "en-UD": "English (Upside Down)", "en-US": "English (US)",
  "en-ZA": "English (South Africa)", "en@pirate": "English (Pirate)", "eo": "Esperanto", "eo-EO": "Esperanto",
  "es": "Español", "es-AR": "Español (Argentine)", "es-419": "Español (Latinoamérica)", "es-CL": "Español (Chile)",
  "es-CO": "Español (Colombia)", "es-EC": "Español (Ecuador)", "es-ES": "Español (España)", "es-LA": "Español (Latinoamérica)",
  "es-NI": "Español (Nicaragua)", "es-MX": "Español (México)", "es-US": "Español (Estados Unidos)", "es-VE": "Español (Venezuela)",
  "et": "eesti keel", "et-EE": "Eesti (Estonia)", "eu": "Euskara", "eu-ES": "Euskara",
  "fa": "فارسی", "fa-IR": "فارسی", "fb-LT": "Leet Speak", "ff": "Fulah",
  "fi": "Suomi", "fi-FI": "Suomi", "fo": "Føroyskt", "fo-FO": "Føroyskt (Færeyjar)",
  "fr": "Français", "fr-CA": "Français (Canada)", "fr-FR": "Français (France)", "fr-BE": "Français (Belgique)",
  "fr-CH": "Français (Suisse)", "fy-NL": "Frysk", "ga": "Gaeilge", "ga-IE": "Gaeilge",
  "gd": "Gàidhlig", "gl": "Galego", "gl-ES": "Galego", "gn-PY": "Avañe\\'ẽ",
  "gu-IN": "ગુજરાતી", "gv": "Gaelg", "gx-GR": "Ἑλληνική ἀρχαία", "he": "עברית‏",
  "he-IL": "עברית‏", "hi": "हिन्दी", "hi-IN": "हिन्दी", "hr": "Hrvatski",
  "hr-HR": "Hrvatski", "hsb": "Hornjoserbšćina", "ht": "Kreyòl", "hu": "Magyar",
  "hu-HU": "Magyar", "hy": "Հայերեն", "hy-AM": "Հայերեն (Հայաստան)", "id": "Bahasa Indonesia",
  "id-ID": "Bahasa Indonesia", "is": "Íslenska", "is-IS": "Íslenska (Iceland)", "it": "Italiano",
  "it-IT": "Italiano", "ja": "日本語", "ja-JP": "日本語 (日本)", "jv-ID": "Basa Jawa",
  "ka-GE": "ქართული", "kk-KZ": "Қазақша", "km": "ភាសាខ្មែរ", "kl": "kalaallisut",
  "km-KH": "ភាសាខ្មែរ", "kab": "Taqbaylit", "kn": "ಕನ್ನಡ", "kn-IN": "ಕನ್ನಡ (India)",
  "ko": "한국어", "ko-KR": "한국어 (한국)", "ku-TR": "Kurdî", "kw": "Kernewek",
  "la": "Latin", "la-VA": "Latin", "lb": "Lëtzebuergesch", "li-NL": "Lèmbörgs",
  "lt": "Lietuvių", "lt-LT": "Lietuvių", "lv": "Latviešu", "lv-LV": "Latviešu",
  "mai": "मैथिली, মৈথিলী", "mg-MG": "Malagasy", "mk": "Македонски", "mk-MK": "Македонски (Македонски)",
  "ml": "മലയാളം", "ml-IN": "മലയാളം", "mn-MN": "Монгол", "mr": "मराठी",
  "mr-IN": "मराठी", "ms": "Bahasa Melayu", "ms-MY": "Bahasa Melayu", "mt": "Malti",
  "mt-MT": "Malti", "my": "ဗမာစကာ", "no": "Norsk", "nb": "Norsk (bokmål)",
  "nb-NO": "Norsk (bokmål)", "ne": "नेपाली", "ne-NP": "नेपाली", "nl": "Nederlands",
  "nl-BE": "Nederlands (België)", "nl-NL": "Nederlands (Nederland)", "nn-NO": "Norsk (nynorsk)", "oc": "Occitan",
  "or-IN": "ଓଡ଼ିଆ", "pa": "ਪੰਜਾਬੀ", "pa-IN": "ਪੰਜਾਬੀ (ਭਾਰਤ ਨੂੰ)", "pl": "Polski",
  "pl-PL": "Polski", "ps-AF": "پښتو", "pt": "Português", "pt-BR": "Português (Brasil)",
  "pt-PT": "Português (Portugal)", "qu-PE": "Qhichwa", "rm-CH": "Rumantsch", "ro": "Română",
  "ro-RO": "Română", "ru": "Русский", "ru-RU": "Русский", "sa-IN": "संस्कृतम्",
  "se-NO": "Davvisámegiella", "sh": "српскохрватски", "si-LK": "සිංහල", "sk": "Slovenčina",
  "sk-SK": "Slovenčina (Slovakia)", "sl": "Slovenščina", "sl-SI": "Slovenščina", "so-SO": "Soomaaliga",
  "sq": "Shqip", "sq-AL": "Shqip", "sr": "Српски", "sr-RS": "Српски (Serbia)",
  "su": "Basa Sunda", "sv": "Svenska", "sv-SE": "Svenska", "sw": "Kiswahili",
  "sw-KE": "Kiswahili", "ta": "தமிழ்", "ta-IN": "தமிழ்", "te": "తెలుగు",
  "te-IN": "తెలుగు", "tg": "забо́ни тоҷикӣ́", "tg-TJ": "тоҷикӣ", "th": "ภาษาไทย",
  "th-TH": "ภาษาไทย (ประเทศไทย)", "fil": "Filipino", "tlh": "tlhIngan-Hol", "tr": "Türkçe",
  "tr-TR": "Türkçe", "tt-RU": "татарча", "uk": "Українська", "uk-UA": "Українська",
  "ur": "اردو", "ur-PK": "اردو", "uz": "O\\'zbek", "uz-UZ": "O\\'zbek",
  "vi": "Tiếng Việt", "vi-VN": "Tiếng Việt", "xh-ZA": "isiXhosa", "yi": "ייִדיש",
  "yi-DE": "ייִדיש (German)", "zh": "中文", "zh-Hans": "中文简体", "zh-Hant": "中文繁體",
  "zh-CN": "中文（中国大陆）", "zh-HK": "中文（香港）", "zh-SG": "中文（新加坡）", "zh-TW": "中文（台灣）",
  "zu-ZA": "isiZulu",
};

function ProfileInput(p: Section & { field: "name" | "location" | "description" | "followedMessage" | "birthday"; label: string; max?: number; note?: string }) {
  const current = () => p.s.me()[p.field] ?? "";
  const value = signal(current());
  const composing = signal(false);
  const changed = () => value() !== current();
  const id = "profile-" + p.field;
  return <View style={{ gap: 6 }}>
    <Text style={type()}>{p.label}</Text>
    <If when={p.field === "birthday"} else={
      <Entry id={id} label={p.label} value={value()} set={value.set} multiline={p.field === "description"} max={p.max}
        locked={p.s.busy()} composition={composing.set} />
    }>
      <DatePicker testID={id} accessibilityLabel={p.label} value={value() || null} cleanable disabled={p.s.busy()}
        onChange={e => value.set(typeof e.value === "string" ? e.value : "")} />
    </If>
    <If when={p.note}><Text style={type(12, colors().navText)}>{p.note}</Text></If>
    <If when={p.field === "description" && !!value() && changed()}>
      <RichText text={value()} origin={p.s.app.origin()} open={p.s.app.openExternal} />
    </If>
    <If when={changed()}>
      <Button primary icon="check" label="保存" testID={id + "-save"} disabled={p.s.busy() || composing()}
        style={{ alignSelf: "flex-start" }} onPress={() => void p.s.save({ [p.field]: value() || null }, true, true)} />
    </If>
  </View>;
}

function Fields(p: Section) {
  let next = 0;
  const initial = p.s.me().fields.map(({ name, value }) => ({ id: next++, name, value }));
  while (initial.length < 4) initial.push({ id: next++, name: "", value: "" });
  const fields = signal(initial);
  const removing = signal(false);
  function reorder(index: number, delta: number) {
    const items = fields().slice();
    const item = items.splice(index, 1)[0];
    if (!removing()) items.splice(index + delta, 0, item);
    fields.set(items);
  }
  function set(id: number, key: "name" | "value", value: string) {
    fields.update(rows => rows.map(row => row.id === id ? { ...row, [key]: value } : row));
  }
  return <View style={{ gap: 10 }}>
    <Text style={type(13, colors().info)}>如果将内容设置为 URL，当链接所指向的网页内包含自己的个人资料链接时，可以显示一个已验证图标。</Text>
    <Each of={fields()} key={f => f.id}>{(f, index) =>
      <View style={[row, { gap: 5 }]}>
        <If when={removing()} else={<View>
          <Tool icon="arrow-up" label="上移" size={26} disabled={index() === 0} onPress={() => reorder(index(), -1)} />
          <Tool icon="arrow-down" label="下移" size={26} disabled={index() + 1 >= fields().length} onPress={() => reorder(index(), 1)} />
        </View>}>
          <Tool icon="x" label="删除" disabled={fields().length <= 1} onPress={() => reorder(index(), 0)} />
        </If>
        <View style={[row, { flex: 1, gap: 8, flexWrap: "wrap" }]}>
          <View style={{ flex: 1, minWidth: 168 }}><Entry id={"field-label-" + f().id} label="标签" value={f().name} placeholder="标签"
            max={256} set={v => set(f().id, "name", v)} /></View>
          <View style={{ flex: 1, minWidth: 168 }}><Entry id={"field-value-" + f().id} label="内容" value={f().value} placeholder="内容"
            max={1500} set={v => set(f().id, "value", v)} /></View>
        </View>
      </View>
    }</Each>
    <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
      <Button primary icon="check" label="保存" testID="save-fields" disabled={p.s.busy()}
        onPress={() => void p.s.save({ fields: fields().filter(f => f.name && f.value).map(({ name, value }) => ({ name, value })) })} />
      <Button icon="plus" label="添加" disabled={fields().length >= 16}
        onPress={() => fields.update(rows => [...rows, { id: next++, name: "", value: "" }])} />
      <Button icon={removing() ? "arrows-sort" : "trash"} label={removing() ? "排序方式" : "删除"} danger={!removing()}
        disabled={!removing() && fields().length <= 1} onPress={() => removing.update(v => !v)} />
    </View>
  </View>;
}

type ImageKind = "avatarId" | "bannerId";
function Images(p: Section & { kind: ImageKind; close(): void }) {
  const after = signal<string[]>([]);
  const files = dataset(p.s, () => p.s.app.browseDrive({ untilId: after().at(-1), limit: 20 }));
  const usable = () => (files.value() ?? []).filter(file => !file.isSensitive && file.type.startsWith("image/"));
  function change(path: string[]) {
    after.set(path);
    files.value.set(null);
    void files.reload();
  }
  return <Dialog accessibilityLabel="从网盘中" testID="profile-images" onCancel={p.close} backdropStyle={{ backgroundColor: colors().modal }}
    style={{ ...sheet(), margin: "auto", padding: 18, gap: 12, width: 492, maxWidth: "92%", maxHeight: "88%" }}>
    <View style={[row, { justifyContent: "space-between" }]}>
      <Text style={type(16, colors().title, 700)}>从网盘中</Text><Tool label="关闭" icon="x" onPress={p.close} />
    </View>
    <Status source={files} />
    <Scroll style={{ maxHeight: 320, flexShrink: 1 }} scrollbar={scrollbar()} contentStyle={[row, { gap: 8, flexWrap: "wrap" }]}>
      <If when={!!files.value() && !usable().length}><Empty label="网盘中无文件" icon="photo" /></If>
      <Each of={usable()} key={file => file.id}>{file =>
        <View role="button" accessibilityLabel={file().name} testID={"pick-" + file().id} focusVisibleStyle={focus()}
          style={{ cursor: "pointer" }} hoverStyle={{ opacity: 0.8 }} onPress={() => {
            const id = file().id;
            p.close();
            void p.s.save({ [p.kind]: id }, true, true);
          }}>
          <RemoteImage url={file().thumbnailUrl || file().url} alt={file().name} style={{ width: 100, height: 100, borderRadius: 8 }} />
        </View>
      }</Each>
    </Scroll>
    <View style={[row, center]}>
      <Tool icon="chevron-left" label="上一页" disabled={!after().length || files.pending()} onPress={() => change(after().slice(0, -1))} />
      <Tool icon="chevron-right" label="下一页" disabled={files.value()?.length !== 20 || files.pending()}
        onPress={() => change([...after(), files.value()!.at(-1)!.id])} />
    </View>
  </Dialog>;
}

function Picture(p: Section & { kind: ImageKind; pick(): void }) {
  const label = p.kind === "avatarId" ? "更换头像" : "更换横幅";
  return <Popup trigger={toggle => <Button primary round disabled={p.s.busy()} label={label} testID={"profile-" + p.kind} onPress={toggle} />}>
    {close => <View>
      <MenuAction icon="cloud" label="从网盘中" testID={"choose-" + p.kind} onPress={() => { close(); p.pick(); }} />
      <If when={p.s.me()[p.kind]}>
        <MenuAction icon="x" label="卸下" testID={"detach-" + p.kind} onPress={() => { close(); void p.s.save({ [p.kind]: null }, true, true); }} />
      </If>
    </View>}
  </Popup>;
}

export function Profile(p: Section) {
  const image = signal<ImageKind | null>(null);
  return <View style={{ gap: 16 }}>
    <View style={{ ...sheet(), overflow: "hidden" }}>
      <View style={{ height: 130, backgroundColor: colors().tinted, alignItems: "flex-end", padding: 16 }}>
        <If when={p.s.me().bannerUrl}><RemoteImage url={p.s.me().bannerUrl!} alt="横幅" style={fill} /></If>
        <Picture s={p.s} kind="bannerId" pick={() => image.set("bannerId")} />
      </View>
      <View style={{ alignItems: "center", marginTop: -50, paddingBottom: 16, gap: 16 }}>
        <Avatar user={{ ...p.s.app.account()!, avatarUrl: p.s.me().avatarUrl, avatarDecorations: p.s.me().avatarDecorations }} size={72} />
        <View style={[row, { gap: 8 }]}>
          <Picture s={p.s} kind="avatarId" pick={() => image.set("avatarId")} />
          <Button label="装饰" round primary icon="sparkles" testID="settings-decorations" onPress={() => p.s.app.openPage("/settings/avatar-decoration")} />
        </View>
      </View>
    </View>
    <Group>
      <ProfileInput s={p.s} field="name" max={30} label="魔王昵称" />
      <ProfileInput s={p.s} field="description" max={500} label="个人简介" note="可以在个人简介中包含 #标签。" />
      <ProfileInput s={p.s} field="location" max={50} label="位置" />
      <ProfileInput s={p.s} field="birthday" label="生日" />
      <Choice id="profile-lang" label="语言" options={languages} search disabled={p.s.busy()} value={p.s.me().lang ?? null}
        change={lang => void p.s.save({ lang }, true, true)} />
    </Group>
    <Folder icon="list" id="profile-fields" label="附加信息编辑">{() => <Fields s={p.s} />}</Folder>
    <Group>
      <ProfileInput s={p.s} field="followedMessage" max={200} label="被关注时的信息"
        note="被关注时，可设置向关注者显示的信息。需要批准才能关注的情况下，心链会在请求被批准后显示。" />
    </Group>
    <Folder id="profile-advanced" label="高级设置">{() => <View>
      <SettingSwitch s={p.s} name="isCat" label="喵！！！！！！！！！！！！" note="喵喵喵？？" dialog />
      <SettingSwitch s={p.s} name="isBot" label="这是一个机器人账号" dialog
        note="如果此账户由程序控制，请启用此项。启用后，此标志可以帮助其他开发人员防止机器人之间产生无限互动的行为，并让 Misskey 的内部系统将此账户识别为机器人。" />
    </View>}</Folder>
    <MenuAction icon="qrcode" label="二维码" onPress={() => p.s.app.openPage("/qr")} />
    <If when={image()}>{kind => <Images s={p.s} kind={kind()} close={() => image.set(null)} />}</If>
  </View>;
}

function Approval(p: Section) {
  const seconds = p.s.me().followApprovalLocalSeconds;
  const initial = seconds || 604800;
  const mode = signal(seconds == null ? "default" : seconds ? "custom" : "disabled");
  const unit = signal(initial % 86400 === 0 ? "day" : "hour");
  const amount = signal(String(initial / (unit() === "day" ? 86400 : 3600)));
  const duration = () => Math.round(Number(amount()) * (unit() === "day" ? 86400 : 3600));
  const invalid = () => !(duration() >= 1 && duration() <= 2592000);
  let timer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => clearTimeout(timer));
  function save() {
    clearTimeout(timer);
    if (mode() === "custom" && invalid()) return;
    const followApprovalLocalSeconds = mode() === "default" ? null : mode() === "disabled" ? 0 : duration();
    if (followApprovalLocalSeconds !== p.s.me().followApprovalLocalSeconds) void p.s.save({ followApprovalLocalSeconds }, false);
  }
  return <View style={{ gap: 9 }}>
    <Text style={type(14, colors().title, 600)}>新账户的关注请求需要批准</Text>
    <Text style={type(13)}>注册未达指定时长的账户的关注将作为关注请求予以保留。这不影响现有的关注者。已开启「自动允许我关注的人的关注请求」的话，对方的关注请求将被自动批准。</Text>
    <If when={p.s.me().isLocked}><Text style={type(13, colors().info)}>因为所有的关注请求都需要批准，因此按时间段设置的规则将不再生效。关闭「关注请求需要批准」后下面的设置将重新生效。</Text></If>
    <Choice id="approval-mode" label="从本地魔王发来的关注" note="以本服务器的账户注册时间来计算时长。" value={mode()}
      options={{ default: "使用默认值（当前为无效）", disabled: "已禁用", custom: "指定时间段" }} disabled={p.s.busy() || p.s.me().isLocked}
      change={v => { mode.set(v); save(); }} />
    <If when={mode() === "custom"}>
      <Text style={type()}>批准所需注册时长</Text>
      <Entry id="approval-time" label="批准所需注册时长" value={amount()} locked={p.s.busy() || p.s.me().isLocked}
        set={v => { amount.set(v); clearTimeout(timer); timer = setTimeout(save, 1000); }} />
      <If when={invalid()}><Text style={type(12, colors().warning)}>输入的时间不正确。请在可输入的范围内输入 1 秒以上的时间。</Text></If>
      <Choice id="approval-unit" label="单位" options={{ hour: "小时", day: "天" }} disabled={p.s.busy() || p.s.me().isLocked}
        value={unit()} change={v => { unit.set(v); save(); }} />
    </If>
  </View>;
}

const periods: Record<string, string> = { "-3600": "1 小时", "-86400": "1天", "-259200": "3天", "-604800": "1 周",
  "-2592000": "1个月", "-7776000": "3个月", "-31104000": "1 年", custom: "自定义" };
function Cutoff(p: Section & { field: "makeNotesFollowersOnlyBefore" | "makeNotesHiddenBefore"; label: string; note: string }) {
  const value = () => p.s.me()[p.field];
  const mode = () => value() == null ? "none" : value()! < 0 ? "relative" : "absolute";
  const custom = signal(mode() === "relative" && !Object.hasOwn(periods, String(value())));
  const months = signal(String(Math.abs(value() ?? 0) / 2592000));
  const save = (stamp: number | null) => void p.s.save({ [p.field]: stamp }, false);
  return <View style={{ gap: 8 }}>
    <Choice id={p.field} label={p.label} value={mode()} disabled={p.s.busy()}
      options={{ none: "无", relative: "超过指定时间的帖子", absolute: "指定日期前的帖子" }}
      change={v => { custom.set(false); save(v === "none" ? null : v === "relative" ? -604800 : Math.floor(Date.now() / 1000)); }} />
    <If when={mode() === "absolute"}>
      <DatePicker testID={p.field + "-date"} accessibilityLabel={p.label} disabled={p.s.busy()}
        value={new Date((value() ?? 0) * 1000).toISOString().slice(0, 10)}
        onChange={e => { if (typeof e.value === "string") save(Math.floor(Date.parse(e.value) / 1000)); }} />
    </If>
    <If when={mode() === "relative"}>
      <Choice hiddenLabel label={p.label} id={p.field + "-period"} value={custom() ? "custom" : String(value())} options={periods}
        disabled={p.s.busy()} change={v => { custom.set(v === "custom"); if (!custom()) save(Number(v)); }} />
      <If when={custom()}>
        <View style={[row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><Entry id={p.field + "-months"} label="月" value={months()} set={months.set} /></View>
          <Text style={type()}>月</Text>
          <Button label="保存" primary disabled={p.s.busy() || !(Number.isSafeInteger(Number(months()) * 2592000) && Number(months()) >= 1)}
            onPress={() => save(-Math.floor(Number(months())) * 2592000)} />
        </View>
      </If>
    </If>
    <Text style={type(12, colors().navText)}>{p.note}</Text>
  </View>;
}

export function Privacy(p: Section) {
  const audience = { public: "公开", followers: "关注者", private: "私密" };
  return <View style={{ gap: 16 }}>
    <Feature s={p.s} image="1f513" color="#aeff00" text="可在此设置如内容可见性、可发现性、批准关注请求等账户隐私设置。" />
    <Group label="批准关注请求">
      <SettingSwitch s={p.s} name="isLocked" label="关注请求需要批准" note="即使启用该功能，只要帖子可见范围不是 “仅关注者”，任何人都可以看到您的帖子。" />
      <Approval s={p.s} />
      <SettingSwitch s={p.s} name="autoAcceptFollowed" label="自动允许我关注的人的关注请求"
        note="就算开启了「关注请求需要批准」或「新账户的关注请求需要批准」，您已关注的账户的关注请求将被自动批准。" />
    </Group>
    <Group>
      <SettingSwitch s={p.s} name="publicReactions" label="将回应设置为公开" note="将您发表过的回应设置成公开可见。" />
      <Choice label="关注的人的公开范围" id="followingVisibility" value={p.s.me().followingVisibility} options={audience}
        disabled={p.s.busy()} change={v => void p.s.save({ followingVisibility: v as Audience }, false)} />
      <Choice label="关注者的公开范围" id="followersVisibility" value={p.s.me().followersVisibility} options={audience}
        disabled={p.s.busy()} change={v => void p.s.save({ followersVisibility: v as Audience }, false)} />
      <SettingSwitch s={p.s} name="hideOnlineStatus" label="隐藏在线状态" note="隐藏在线状态后，可能会降低搜索等功能的便利性。" />
      <SettingSwitch s={p.s} name="noCrawle" label="拒绝搜索引擎的索引" note="拒绝搜索引擎收录（索引）您的个人资料，帖子，页面等。" />
      <SettingSwitch s={p.s} name="preventAiLearning" label="拒绝用于训练生成式 AI"
        note="要求文章生成 AI 或图像生成 AI 不能够以发布的帖子和图像等内容作为学习对象。这是通过在 HTML 响应中包含 noai 标志来实现的，这不能完全阻止 AI 学习你的发布内容，并不是所有 AI 都会遵守这类请求。" />
      <SettingSwitch s={p.s} name="isExplorable" label="使账号可见。" note="关闭时，账号不会显示在「发现」中。" />
    </Group>
    <Group label="心链">
      <If when={p.s.app.account()?.policies?.chatAvailability === "unavailable"}><Text style={type(13)}>此服务器或者账户还未开启心链功能。</Text></If>
      <Choice id="settings-chatScope" label="谁可以向我发起私信请求" value={p.s.me().chatScope ?? "everyone"} disabled={p.s.busy()}
        options={{ everyone: "任何人", followers: "仅关注者", following: "仅关注的人", mutual: "仅相互关注", none: "没有人" }}
        note="新私信会先放在「私信请求」里，回复后才会进入会话列表。你主动联系过的人仍可以回复你。"
        change={v => void p.s.save({ chatScope: v as SettingsData["chatScope"] }, false)} />
    </Group>
    <Group label="锁定">
      <SettingSwitch s={p.s} name="requireSigninToViewContents" label="需要登录才能显示内容"
        note="您发布的所有帖子将变成需要登入后才会显示。有望防止爬虫收集各种信息。没有 URL 预览（OGP）、内嵌网页、引用帖子的功能的服务器也将无法显示。" />
      <Cutoff s={p.s} field="makeNotesFollowersOnlyBefore" label="可将过去的帖子设为仅关注者可见"
        note="开启此设定时，超过设定的时间或日期后，帖子将变为仅关注者可见。关闭后帖子的公开状态将恢复成原本的设定。" />
      <Cutoff s={p.s} field="makeNotesHiddenBefore" label="将过去的帖子设为私密"
        note="开启此设定时，超过设定的时间或日期后，帖子将变为仅自己可见。关闭后帖子的公开状态将恢复成原本的设定。" />
      <Text style={type(13, colors().warning)}>此限制功能非常简单，在与远程服务器联合等情形时可能不适用。</Text>
    </Group>
  </View>;
}

type Pick = { choice: Decoration; index?: number };
function DecorationDialog(p: Section & { picked: Pick; close(): void }) {
  const { choice, index } = p.picked;
  const before = index == null ? null : p.s.me().avatarDecorations[index];
  const angle = signal(before?.angle ?? 0);
  const x = signal(before?.offsetX ?? 0);
  const y = signal(before?.offsetY ?? 0);
  const flip = signal(!!before?.flipH);
  const preview = () => {
    const entries = [...p.s.me().avatarDecorations];
    const entry = { id: choice.id, url: choice.url, angle: angle(), offsetX: x(), offsetY: y(), flipH: flip() };
    if (index == null) entries.push(entry);
    else entries[index] = entry;
    return entries;
  };
  const denied = () => index == null && (p.s.me().avatarDecorations.length >= p.s.me().decorationLimit ||
    (choice.roleIdsThatCanBeUsedThisDecoration.length > 0 && !p.s.me().roleIds.some(id => choice.roleIdsThatCanBeUsedThisDecoration.includes(id))));
  function apply(detach: boolean) {
    const entries = preview();
    if (detach && index != null) entries.splice(index, 1);
    p.close();
    void p.s.save({ avatarDecorations: entries.map(({ id, angle, offsetX, offsetY, flipH }) => ({ id, angle, offsetX, offsetY, flipH })) }, true, true);
  }
  const ranges = [
    { label: "角度", value: angle, bound: 0.5, scale: 360, suffix: "°" },
    { label: "X 位置", value: x, bound: 0.25, scale: 100, suffix: "%" },
    { label: "Y 位置", value: y, bound: 0.25, scale: 100, suffix: "%" },
  ];
  return <Dialog testID="decoration-dialog" onCancel={p.close} accessibilityLabel="头像挂件" backdropStyle={{ backgroundColor: colors().modal }}
    style={{ ...sheet(), margin: "auto", width: 400, maxWidth: "95%", maxHeight: "90%", padding: 18, gap: 12 }}>
    <View style={[row, { justifyContent: "space-between" }]}>
      <Text style={type(15, colors().title, 700)}>头像挂件</Text><Tool label="关闭" icon="x" onPress={p.close} />
    </View>
    <Scroll style={{ flexShrink: 1 }} contentStyle={{ gap: 10 }}>
      <View style={{ alignItems: "center", gap: 14, paddingBottom: 20 }}>
        <Text style={type(15, colors().title, 600)}>{choice.name}</Text>
        <Avatar user={{ ...p.s.app.account()!, avatarDecorations: preview() }} size={64} />
      </View>
      <Each of={ranges} key={r => r.label}>{r =>
        <View style={{ gap: 4 }}>
          <Text style={type(13)}>{r().label + "    " + Math.floor(r().value() * r().scale) + r().suffix}</Text>
          <Slider accessibilityLabel={r().label} min={-r().bound} max={r().bound} step={0.025} value={r().value()}
            onChange={e => { if (typeof e.value === "number") r().value.set(e.value); }} />
        </View>
      }</Each>
      <Switch label="翻转" enabled={flip()} testID="decoration-flip" onPress={() => flip.set(!flip())} />
    </Scroll>
    <View style={[row, center, { gap: 8 }]}>
      <Button label={index == null ? "佩戴" : "更新"} primary round icon="check" testID="decoration-apply" disabled={denied()} onPress={() => apply(false)} />
      <If when={index != null}><Button label="卸下" round icon="x" testID="decoration-remove" onPress={() => apply(true)} /></If>
    </View>
  </Dialog>;
}

export function Decorations(p: Section) {
  const chosen = signal<Pick | null>(null);
  const items = dataset(p.s, p.s.api.decorations);
  function installed(item: Installed) {
    return items.value()?.find(d => d.id === item.id) ?? { ...item, name: "?", roleIdsThatCanBeUsedThisDecoration: [] };
  }
  const categories = () => Array.from(new Set(items.value()?.map(d => d.category ?? "") ?? []));
  function tile(d: Decoration, index?: number) {
    const active = index != null;
    const locked = d.roleIdsThatCanBeUsedThisDecoration.length > 0 && !p.s.me().roleIds.some(id => d.roleIdsThatCanBeUsedThisDecoration.includes(id));
    return <View role="button" accessibilityLabel={d.name} testID={active ? "worn-" + index : "decoration-" + d.id}
      style={[center, { width: 134, minHeight: 136, cursor: "pointer", gap: 12, borderRadius: 10, backgroundColor: colors().panel }]}
      focusVisibleStyle={focus()} hoverStyle={{ backgroundColor: colors().tinted }} disabled={p.s.busy()} onPress={() => chosen.set({ choice: d, index })}>
      <Avatar user={{ ...p.s.app.account()!, avatarDecorations: [active ? p.s.me().avatarDecorations[index!] : { id: d.id, url: d.url }] }} size={52} />
      <Text style={[type(13, locked ? colors().navText : colors().title), { numberOfLines: 1, maxWidth: 124 }]}>{d.name}</Text>
    </View>;
  }
  return <View style={{ gap: 16 }}>
    <Text style={type(14, colors().info)}>{"最多可添加 " + p.s.me().decorationLimit + " 个挂件 (剩余：" + (p.s.me().decorationLimit - p.s.me().avatarDecorations.length) + ")"}</Text>
    <View style={{ alignItems: "center", paddingVertical: 24 }}>
      <Avatar user={{ ...p.s.app.account()!, avatarDecorations: p.s.me().avatarDecorations }} size={72} />
    </View>
    <Status source={items} />
    <If when={p.s.me().avatarDecorations.length}>
      <Group label="已使用">
        <View style={[row, { flexWrap: "wrap", gap: 12 }]}>
          <Each of={p.s.me().avatarDecorations} key={(d, i) => d.id + "-" + i}>{(d, i) => tile(installed(d()), i())}</Each>
        </View>
        <Button label="全部卸下" danger testID="decorations-remove-all" disabled={p.s.busy()}
          onPress={() => p.s.ask("detach-all", "你确定吗？", () => void p.s.save({ avatarDecorations: [] }, true, true))} />
      </Group>
    </If>
    <Each of={categories()} key={c => c}>{c =>
      <Folder open label={c() || "其他"} id={"decorations-" + c()}>{() =>
        <View style={[row, { flexWrap: "wrap", gap: 12 }]}>
          <Each of={(items.value() ?? []).filter(d => (d.category ?? "") === c())} key={d => d.id}>{d => tile(d())}</Each>
        </View>}
      </Folder>
    }</Each>
    <If when={chosen()}>{pick => <DecorationDialog s={p.s} picked={pick()} close={() => chosen.set(null)} />}</If>
  </View>;
}
