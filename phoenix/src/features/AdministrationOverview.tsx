// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { Canvas, createMotion, effect, signal, Text, untracked, View, type JSX, type ViewRef } from "nsh";
import type { AdminUser } from "../camp/administration";
import { Avatar } from "../ui/Avatar";
import { Icon, Tip, type IconName } from "../ui/control";
import { mediaHidden } from "../ui/media";
import { reduceMotion } from "../ui/preferences";
import { center, colors, contentWidth, fade, focus, row, sheet, type } from "../ui/theme";
import { dataset, Status } from "./AccountSettingsControls";
import { handle, type Panel } from "./AdministrationControls";
import { Active, Heatmap, Retained } from "./AdministrationCharts";

export const overviewInset = () => Math.max(contentWidth() < 620 ? 12 : 24, (contentWidth() - 1000) / 2);

function Section(p: { id: string; label: string; width: number; children?: JSX.Element }) {
  const expanded = signal(true);
  let container: ViewRef;
  function toggle() {
    if (!reduceMotion()) container.animateLayout({ type: "bezier", duration: 500, bezier: [0.25, 0.1, 0.25, 1] });
    expanded.update(v => !v);
  }
  return <View ref={v => { container = v; }} style={{ width: p.width }}>
    <View testID={"admin-section-" + p.id} role="button" accessibilityLabel={p.label}
      accessibilityState={{ expanded: expanded() }} onPress={toggle} focusVisibleStyle={focus()}
      style={[row, { paddingVertical: p.width > 500 ? 12 : 8, gap: 16, cursor: "pointer" }]}>
      <Text style={type(14)}>{p.label}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: colors().divider }} />
      <Icon name={expanded() ? "chevron-up" : "chevron-down"} size={14} />
    </View>
    <View accessibilityElementsHidden={!expanded()} style={{ overflow: "hidden", height: expanded() ? undefined : 0,
      opacity: expanded() ? 1 : 0, pointerEvents: expanded() ? "auto" : "none",
      transitionProperty: "opacity", transitionDuration: reduceMotion() ? 0 : 500 }}>
      <View style={{ flexShrink: 0 }}>{p.children}</View>
    </View>
  </View>;
}

function Zoom(p: { children?: JSX.Element }) {
  const motion = createMotion({ enter: { duration: 500, keyframes: { opacity: [0, 1], scale: [0.9, 1] } } });
  return <View style={reduceMotion() ? {} : motion.style}>{p.children}</View>;
}

function Metric(p: { icon: IconName; label: string; value: number; diff?: number; bg: string; color: string; width: number }) {
  const count = signal(0);
  effect(() => {
    const value = p.value;
    if (mediaHidden() || reduceMotion()) { count.set(value); return; }
    const from = untracked(() => count());
    if (value === from) return;
    let start: number | undefined;
    function step(time: number) {
      start ??= time;
      const progress = Math.min(1, (time - start) / 500);
      count.set(Math.floor(from + progress * (value - from)));
      if (progress < 1) frame = requestAnimationFrame(step);
    }
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  });
  return <View style={[sheet(), row, { width: p.width, gap: 12, padding: 12 }]}>
    <View style={[center, { height: 46, width: 46, borderRadius: 10, backgroundColor: p.bg }]}>
      <Icon name={p.icon} size={17} color={p.color} />
    </View>
    <View style={{ flex: 1 }}>
      <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
        <Text style={type(17, colors().title, 700)}>{count().toLocaleString()}</Text>
        <If when={p.diff != null}>
          <View tooltip={<Tip text="与前一日相比" />} accessibilityLabel={"与前一日相比 " + p.diff}>
            <Text style={type(11, p.diff! > 0 ? colors().success : p.diff! < 0 ? colors().error : colors().navText)}>
              {(p.diff! > 0 ? "+" : "") + p.diff?.toLocaleString()}
            </Text>
          </View>
        </If>
      </View>
      <Text style={type(11, colors().navText)}>{p.label}</Text>
    </View>
  </View>;
}

const tileWidth = (width: number, min: number) => (width + 12) / Math.max(1, Math.floor((width + 12) / (min + 12))) - 12;

function Stats(p: Panel & { width: number }) {
  const s = p.s;
  const stats = dataset(s, s.admin.stats);
  const online = dataset(s, s.admin.online);
  const emojis = dataset(s, async () => (await s.app.listEmojis()).length);
  const users = dataset(s, () => s.admin.previous("users"));
  const notes = dataset(s, () => s.admin.previous("notes"));
  const width = () => tileWidth(p.width, 190);
  return <View>
    <Status source={stats} />
    <If when={stats.value()}>{data =>
      <Zoom>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          <Metric label="Users" icon="users" color="#3d96c1" bg="#0088d726" width={width()} value={data().originalUsersCount}
            diff={users.value() == null ? undefined : data().originalUsersCount - users.value()!} />
          <Metric label="Notes" icon="pencil" color="#86b300" bg="#86b30026" width={width()} value={data().originalNotesCount}
            diff={notes.value() == null ? undefined : data().originalNotesCount - notes.value()!} />
          <If when={data().instances != null}>
            <Metric label="Instances" icon="planet" color="#d76d00" bg="#e96b0026" width={width()} value={data().instances!} />
          </If>
          <If when={emojis.value() != null}>
            <Metric label="Custom emojis" icon="icons" color="#dfc300" bg="#d5ba0026" width={width()} value={emojis.value()!} />
          </If>
          <If when={online.value() != null}>
            <Metric label="Online" icon="access-point" color="#c01ac3" bg="#8a00d126" width={width()} value={online.value()!} />
          </If>
        </View>
      </Zoom>
    }</If>
  </View>;
}

function Moderators(p: Panel) {
  const data = dataset(p.s, p.s.admin.moderators);
  return <View>
    <Status source={data} />
    <If when={data.value()}>{rows =>
      <Zoom>
        <View style={[sheet(), row, { padding: 12, gap: 12, flexWrap: "wrap", justifyContent: "center" }]}>
          <Each of={rows()} key={u => u.id}>{user =>
            <View role="button" accessibilityLabel={handle(user())} testID={"admin-moderator-" + user().id}
              onPress={() => p.s.app.openPage("/admin/user/" + user().id)} focusVisibleStyle={focus()}
              style={[fade(), { cursor: "pointer", borderRadius: 20 }]} hoverStyle={{ opacity: 0.8 }}>
              <Avatar user={user()} size={40} status />
            </View>
          }</Each>
        </View>
      </Zoom>
    }</If>
  </View>;
}

function RecentCard(p: Panel & { user: AdminUser; width: number }) {
  const history = dataset(p.s, () => p.s.admin.userActivity(p.user.id));
  return <View role="button" accessibilityLabel={handle(p.user)} testID={"admin-person-" + p.user.id}
    onPress={() => p.s.app.openPage("/admin/user/" + p.user.id)} focusVisibleStyle={focus()}
    style={[row, fade(), sheet(), { padding: 16, gap: 12, width: p.width, borderRadius: 8, cursor: "pointer" }]}
    hoverStyle={{ backgroundColor: colors().highlight }}>
    <Avatar size={34} user={p.user} status />
    <View style={{ flex: 1 }}>
      <Text style={[type(13), { lineHeight: 18, numberOfLines: 1 }]}>{p.user.name || p.user.username}</Text>
      <Text style={[type(12, colors().navText), { lineHeight: 16, numberOfLines: 1 }]}>{handle(p.user)}</Text>
    </View>
    <If when={history.value()?.length}>
      <Canvas accessibilityElementsHidden style={{ width: 30, height: 30 }} draw={cx => {
        const values = history.value()!;
        const peak = Math.max(1, ...values);
        const x = (i: number) => i * 26 / Math.max(1, values.length - 1) + 2;
        const y = (i: number) => 28 - values[i] / peak * 26;
        const color = colors().accent;
        const gradient = cx.createLinearGradient(0, 0, 0, 30);
        gradient.addColorStop(0, color);
        gradient.addColorStop(1, "transparent");
        cx.beginPath();
        cx.moveTo(x(0), y(0));
        for (let i = 1; i < values.length; i++) cx.lineTo(x(i), y(i));
        cx.strokeStyle = color;
        cx.lineWidth = 1.2;
        cx.stroke();
        const last = values.length - 1;
        cx.lineTo(x(last), 28);
        cx.lineTo(2, 28);
        cx.fillStyle = gradient;
        cx.globalAlpha = 0.65;
        cx.fill();
        cx.globalAlpha = 1;
        cx.fillStyle = color;
        cx.beginPath();
        cx.arc(x(last), y(last), 1.8, 0, Math.PI * 2);
        cx.fill();
      }} />
    </If>
  </View>;
}

function Recent(p: Panel & { width: number }) {
  const rows = dataset(p.s, p.s.admin.recent);
  effect(() => {
    if (mediaHidden() || !p.s.current()) return;
    const id = setInterval(() => { if (!rows.pending() && p.s.current()) void rows.reload(); }, 60000);
    return () => clearInterval(id);
  });
  return <View>
    <If when={!rows.value()}><Status source={rows} /></If>
    <If when={rows.value()}>{list =>
      <Zoom>
        <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
          <Each of={list().slice(0, 5)} key={u => u.id}>{user =>
            <RecentCard s={p.s} user={user()} width={tileWidth(p.width, 200)} />
          }</Each>
        </View>
      </Zoom>
    }</If>
  </View>;
}

export function Dashboard(p: Panel) {
  const width = signal(contentWidth() - overviewInset() * 2);
  const column = () => width() >= 816 ? (width() - 16) / 2 : width();
  return <View testID="admin-dashboard" onLayout={e => width.set(e.bounds.size.width)}
    style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 16 }}>
    <Section id="stats" label="Stats" width={column()}><Stats s={p.s} width={column()} /></Section>
    <Section id="active" label="Active users" width={column()}><Active s={p.s} /></Section>
    <Section id="heatmap" label="Heatmap" width={column()}><Heatmap s={p.s} /></Section>
    <Section id="retention" label="Retention rate" width={column()}><Retained s={p.s} /></Section>
    <Section id="moderators" label="Moderators" width={column()}><Moderators s={p.s} /></Section>
    <Section id="new" label="New users" width={column()}><Recent s={p.s} width={column()} /></Section>
  </View>;
}
