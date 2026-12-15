// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Scroll, signal, Text, View } from "nsh";
import { Dialog, Slider } from "nsh/base";
import { validFields, type ServerField, type ServerGroup, type SettingsValue, type SettingsValues } from "../camp/admin-settings";
import { Button, FadeIn, MenuAction, Switch } from "../ui/control";
import { ColorInput } from "../ui/ColorInput";
import { colors, contentWidth, fade, focus, row, scrollbar, sheet, type } from "../ui/theme";
import { Choice, dataset, Entry, Folder, Group, QuestionDialog, Status } from "./AccountSettingsControls";
import type { AdminScope, Panel } from "./AdministrationControls";
import { serverPages } from "./AdministrationFields";

const margin = () => Math.max(contentWidth() < 620 ? 12 : 24, (contentWidth() - 700) / 2);
type PageData = Awaited<ReturnType<AdminScope["admin"]["settings"]["read"]>>;
type FormProps = Panel & { group: ServerGroup; data: PageData };

function fieldState(p: FormProps) {
  const { s, group, data } = p;
  const api = s.admin.settings;
  const saved = signal(data.fields[group.id]);
  const current = signal(saved());
  const hasSecret = signal(data.hasSecret);
  const dirty = (key: string) => {
    const normalize = (value: SettingsValue) => value === "" ? null : value;
    return normalize(saved()[key]) !== normalize(current()[key]);
  };
  const changes = () => group.fields.filter(field => dirty(field.key)).length;
  const valid = () => validFields(group, current());
  const allowed = () => s.current() && !!s.app.account()?.isAdmin;
  function save(changed?: string, to?: string) {
    if (!allowed() || s.busy() || !valid()) return;
    const snapshot = current();
    void s.change(() => api.save(group, snapshot, changed), result => {
      if (!allowed()) return;
      const next = result?.fields[group.id] ?? snapshot;
      if (result) hasSecret.set(result.hasSecret);
      saved.set(next);
      current.set(next);
      if (group.id !== "achievement") void s.app.refreshSite().catch(() => {});
      if (to && group.id === "sms") void s.app.withDialog(api.sms(to)).catch(e => {
        if (allowed()) s.app.inform(e.message);
      });
    }, true).finally(() => {
      if (changed && s.owns() && current() === snapshot && saved() !== snapshot) current.set(saved());
    });
  }
  function change(key: string, value: SettingsValue) {
    if (s.busy() || !allowed() || current()[key] === value) return;
    const accept = () => {
      current.set({ ...current(), [key]: value });
      if (group.mode === "immediate") save(key);
    };
    if (key === "disableRegistration" && value) s.ask("server-registration", "理解注意事项后再开启。", accept);
    else accept();
  }
  return { s, group, data, current, saved, dirty, changes, change, save, valid, allowed, hasSecret };
}
type Form = ReturnType<typeof fieldState>;

function Setting(p: { form: Form; field: ServerField }) {
  const f = p.form;
  const field = p.field;
  const key = field.key;
  const id = "server-" + key;
  const value = () => f.current()[key];
  const label = () => field.label + (!f.group.mode && f.dirty(key) ? "  有变更" : "");
  const change = (next: SettingsValue) => f.change(key, next);
  const note = () => key === "accessKeySecret" ? f.hasSecret() ? "已配置，留空不修改" : "请输入 AccessKey Secret" :
    field.note?.replace("{host}", new URL(f.s.app.origin()).host);
  const disabled = f.s.busy;
  function input() {
    if (field.type === "toggle") return <Switch testID={id} label={label()} enabled={!!value()} note={note()}
      disabled={disabled()} onPress={() => change(!value())} />;
    if (field.type === "select") return <Choice id={id} label={label()} value={String(value())} options={field.choices!}
      note={note()} disabled={disabled()} change={change} />;
    if (field.type === "radio") return <View style={{ gap: 10 }}>
      <Text style={type()}>{label()}</Text>
      <View style={[row, { gap: 10, flexWrap: "wrap" }]}>
        <Each of={Object.entries(field.choices!)} key={item => item[0]}>{entry => {
          const chosen = () => value() === entry()[0];
          return <View role="radio" accessibilityLabel={entry()[1]} accessibilityState={{ checked: chosen() }} testID={id + "-" + entry()[0]}
            disabled={disabled()} onPress={() => change(entry()[0])} focusVisibleStyle={focus()}
            style={[row, fade(), { gap: 8, paddingHorizontal: 14, paddingVertical: 11, cursor: "pointer",
              borderRadius: 8, borderWidth: 1, borderColor: chosen() ? colors().accent : colors().border,
              backgroundColor: chosen() ? colors().tinted : colors().panel }]} hoverStyle={{ borderColor: colors().accent }}>
            <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: chosen() ? 5 : 1,
              borderColor: chosen() ? colors().accent : colors().navText }} />
            <Text style={type()}>{entry()[1]}</Text>
          </View>;
        }}</Each>
      </View>
    </View>;
    if (field.type === "range") return <View style={{ gap: 6 }}>
      <Text style={type()}>{label()}  {Number(value()) + 1}</Text>
      <Slider min={0} max={4} step={1} value={Number(value())} testID={id} accessibilityLabel={label()}
        trackStyle={{ height: 32, paddingHorizontal: 16, justifyContent: "center" }}
        indicatorStyle={{ height: 3, borderRadius: 2, backgroundColor: colors().border }}
        rangeStyle={{ borderRadius: 2, backgroundColor: colors().accent }}
        thumbStyle={{ width: 19, height: 19, borderRadius: 10, backgroundColor: colors().accent }}
        onChange={e => { if (typeof e.value === "number") change(e.value); }} />
      <Text style={type(12, colors().navText)}>{note()}</Text>
    </View>;
    if (field.type === "color") return <View style={{ gap: 8 }}>
      <Text style={type(12)}>{label()}</Text>
      <ColorInput id={id} label={field.label} value={String(value() ?? "")} locked={disabled()} change={change} />
    </View>;
    return <View style={{ gap: 6 }}>
      <Text style={type()}>{label()}</Text>
      <Entry id={id} label={field.label} locked={disabled()} value={String(value() ?? "")} set={v => {
        change(field.type === "number" && /^-?\d+$/.test(v) ? Number(v) : v);
      }} multiline={field.type === "area" || field.type === "lines"} masked={field.type === "secret"} />
      <If when={note()}><Text style={type(12, colors().navText)}>{note()}</Text></If>
    </View>;
  }
  return <If when={!field.when || !!f.current()[field.when]}>
    <View style={{ gap: 8 }}>
      <If when={key === "smtpHost"}><Text style={type(15, colors().title, 700)}>SMTP 服务器设置</Text></If>
      <If when={key === "accessKeyId"}><Text style={type(13)}>使用阿里云号码认证服务发送短信。</Text></If>
      {input()}
      <If when={key === "disableRegistration"}>
        <Button flat label="仅支持中国大陆手机号" onPress={() => f.s.app.openPage("/admin/verification-settings")} />
      </If>
      <If when={key === "enableFanoutTimeline"}>
        <Button flat label="详情" onPress={() => f.s.app.openExternal("https://misskey-hub.net/docs/for-admin/features/ftt/")} />
      </If>
      <If when={key === "smtpPass"}><Text style={type(12, colors().navText)}>将用户名和密码留空可以禁用 SMTP 验证</Text></If>
      <If when={key === "notesPerOneAd" && Number(value()) > 0 && Number(value()) < 20}>
        <Text style={type(13)}>广告投放时间间隔过短将可能显著损害使用体验。</Text>
      </If>
      <If when={key === "repositoryUrl" && f.group.id === "info" && !f.data.providesTarball && !value()}>
        <Text style={type(13)}>若仓库并未公开，则需要提供 tarball 作为替代。详情请看 .config/example.yml。</Text>
      </If>
    </View>
  </If>;
}

function Fields(p: { form: Form }) {
  const f = p.form;
  return <View style={{ gap: 16 }}>
    <If when={f.group.note}><Text style={type(14)}>{f.group.note}</Text></If>
    <Each of={f.group.fields} key={field => field.key}>{field => <Setting field={field()} form={f} />}</Each>
    <If when={f.group.mode === "save"}>
      <Button primary label="保存" testID={"server-save-" + f.group.id} disabled={f.s.busy()} onPress={() => f.save()} style={{ alignSelf: "flex-start" }} />
    </If>
    <If when={!f.group.mode && f.changes() > 0}>
      <FadeIn style={{ ...row, gap: 10, flexWrap: "wrap", paddingTop: 7 }}>
        <Text style={[type(13), { flex: 1 }]}>有 {f.changes()} 处更改</Text>
        <Button round danger icon="x" testID={"server-discard-" + f.group.id} label="取消" disabled={f.s.busy()} onPress={() => f.current.set(f.saved())} />
        <Button round primary icon="check" testID={"server-save-" + f.group.id} label="保存" disabled={f.s.busy() || !f.valid()} onPress={() => f.save()} />
      </FadeIn>
    </If>
  </View>;
}

function FolderForm(p: FormProps) {
  const f = fieldState(p);
  const group = p.group;
  const hint = () => {
    if (!group.mode && f.changes()) return "有变更";
    const active = f.saved()[group.fields[0].key];
    if (group.id === "detection") return group.fields[0].choices?.[String(active)];
    if (["ftt", "rbt", "logging", "email-validation"].includes(group.id) && active) return "Enabled";
    return undefined;
  };
  if (!group.label) return <Group><Fields form={f} /></Group>;
  return <Folder id={"server-group-" + group.id} icon={group.icon} label={group.label} hint={hint()} open={group.open}>
    {() => <Fields form={f} />}
  </Folder>;
}

function Destination(p: { form: Form; close(): void }) {
  const f = p.form;
  const sms = f.group.id === "sms";
  const label = sms ? "发送测试短信" : "邮件发送测试";
  const value = signal(sms ? "" : f.data.maintainer);
  const composing = signal(false);
  const valid = () => !composing() && value().length >= (sms ? 11 : 1);
  function submit() {
    if (!valid() || !f.allowed()) return;
    const to = value();
    p.close();
    if (sms) f.save(undefined, to);
    else void f.s.change(() => f.s.admin.settings.email(to), () => {}, true);
  }
  return <Dialog testID="server-destination" accessibilityLabel={label} onCancel={p.close} closeOnEscape={!composing()}
    backdropStyle={{ backgroundColor: colors().modal }}
    style={{ ...sheet(), alignSelf: "center", margin: "auto", width: 360, maxWidth: "95%", borderRadius: 16, padding: 28, gap: 16 }}>
    <Text style={[type(16, colors().title, 700), { textAlign: "center" }]}>{label}</Text>
    <If when={sms}><Text style={type(14)}>将先保存当前配置，再使用注册模板发送一条测试短信。测试短信计入发送限额。</Text></If>
    <Entry id="server-test-address" label={label} placeholder={sms ? undefined : "test@example.com"} value={value()} set={value.set} composition={composing.set} />
    <View style={[row, { gap: 8, justifyContent: "center" }]}>
      <Button round primary label="OK" testID="server-test-confirm" disabled={!valid()} onPress={submit} />
      <Button round label="取消" testID="server-test-cancel" onPress={p.close} />
    </View>
  </Dialog>;
}

function FooterForm(p: FormProps) {
  const f = fieldState(p);
  const sms = p.group.id === "sms";
  const email = p.group.id === "email";
  const testing = signal(false);
  const canTest = () => !f.s.busy() && f.valid() && (sms ? !!f.current().enablePhoneVerification :
    !f.changes() && !!f.saved().enableEmail && !!String(f.saved().smtpHost ?? "").trim());
  return <View style={{ flex: 1 }}>
    <Scroll testID="administration" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
      contentStyle={{ paddingHorizontal: margin(), paddingVertical: 20 }}>
      <FadeIn><Fields form={f} /></FadeIn>
    </Scroll>
    <View style={[row, { gap: 8, paddingVertical: 16, paddingHorizontal: margin(), borderTopWidth: 1,
      backgroundColor: colors().panel, borderColor: colors().divider, flexWrap: "wrap" }]}>
      <Button round primary icon="check" label="保存" testID={"server-save-" + p.group.id} disabled={f.s.busy() || !f.valid()} onPress={() => f.save()} />
      <If when={email || sms}>
        <Button round icon="send" label={sms ? "发送测试短信" : "邮件发送测试"} testID="server-test" disabled={!canTest()} onPress={() => testing.set(true)} />
      </If>
    </View>
    <If when={testing()}><Destination form={f} close={() => testing.set(false)} /></If>
  </View>;
}

export function ServerSettings(p: Panel & { path: string }) {
  const { s, path } = p;
  const groups = serverPages[path].groups;
  const source = dataset(s, () => s.admin.settings.read(groups));
  return <View style={{ flex: 1 }}>
    <If when={source.value()} else={<Status source={source} />}>{data => {
      if (groups[0].mode === "footer") return <FooterForm s={s} data={data()} group={groups[0]} />;
      return <Scroll testID="administration" style={{ flex: 1 }} smoothWheel scrollbar={scrollbar()}
        contentStyle={{ paddingHorizontal: margin(), paddingVertical: 20 }}>
        <FadeIn style={{ gap: 16 }}>
          <If when={path === "/admin/security"}>
            <MenuAction icon="shield" label="Bot防御" testID="server-captcha" onPress={() => s.web()} />
          </If>
          <Each of={groups} key={group => group.id}>{g => <FolderForm s={s} data={data()} group={g()} />}</Each>
          <If when={path === "/admin/settings"}>
            <Button primary label="Open setup wizard" onPress={() => s.web()} style={{ alignSelf: "flex-start" }} />
          </If>
        </FadeIn>
      </Scroll>;
    }}</If>
    <QuestionDialog s={s} />
  </View>;
}
