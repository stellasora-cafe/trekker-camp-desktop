// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { cleanup, createAnimatedValue, signal, View, type PanEvent, type ViewRef } from "nsh";
import { condition, type Formula } from "../camp/admin-roles";
import { Button, Icon, Tool } from "../ui/control";
import { reduceMotion } from "../ui/preferences";
import { colors, fade, row } from "../ui/theme";
import { Choice, dataset, Status } from "./AccountSettingsControls";
import type { Panel } from "./AdministrationControls";
import { RoleNumber } from "./AdministrationRolePolicies";

export const conditions: Record<string, string> = {
  isLocal: "是本地用户", isSuspended: "停用的用户", isLocked: "锁推用户", isBot: "机器人用户",
  isCat: "猫猫用户", isExplorable: "启用 “使账号可见” 的用户", roleAssignedTo: "已分配给手动角色",
  createdLessThan: "账户创建时间少于", createdMoreThan: "账户创建时间超过",
  followersLessThanOrEq: "关注者不多于", followersMoreThanOrEq: "关注者不少于",
  followingLessThanOrEq: "关注人数不多于", followingMoreThanOrEq: "关注人数不少于",
  notesLessThanOrEq: "帖子数在～以下", notesMoreThanOrEq: "帖子数在～以上",
  and: "符合以下全部条件", or: "符合以下任一条件", not: "不符合以下任何条件",
};

function children(node: Formula) {
  if (node.type === "not" && typeof node.value === "object" && node.value) return [node.value];
  return node.values ?? [];
}

function nodes(root: Formula): Formula[] {
  return [root, ...children(root).flatMap(nodes)];
}

function replace(root: Formula, id: string, change: (node: Formula) => Formula): Formula {
  if (root.id === id) return change(root);
  if (root.values) return { ...root, values: root.values.map(child => replace(child, id, change)) };
  if (root.type === "not" && root.value && typeof root.value === "object") {
    return { ...root, value: replace(root.value, id, change) };
  }
  return root;
}

// Insertion index is measured among the destination's remaining children.
export function moveCondition(root: Formula, id: string, destination: string, index: number) {
  const all = nodes(root);
  const parent = all.find(node => node.values?.some(child => child.id === id));
  const moving = parent?.values?.find(child => child.id === id);
  const group = all.find(node => node.id === destination);
  if (!parent || !moving || !group?.values || nodes(moving).some(node => node.id === destination)) return root;
  const removed = replace(root, parent.id, node => ({ ...node, values: node.values!.filter(child => child.id !== id) }));
  return replace(removed, destination, node => {
    const values = [...node.values!];
    values.splice(index, 0, moving);
    return { ...node, values };
  });
}

type Editor = Panel & { value: Formula; locked: boolean; set(formula: Formula): void };

function formulaTree(p: Editor) {
  const roles = dataset(p.s, p.s.admin.roleEditor.manual);
  const refs = new Map<string, ViewRef>();
  function update(next: Formula) {
    if (p.locked || !p.s.current()) return;
    if (!reduceMotion()) refs.get(p.value.id)?.animateLayout({ type: "bezier", duration: 200, bezier: [0, 0, 0.58, 1] });
    p.set(next);
  }
  async function drop(e: PanEvent, id: string) {
    if (e.cancelled || p.locked) return;
    const root = p.value;
    const x = e.origin.x + e.translation.x;
    const y = e.origin.y + e.translation.y;
    const order = nodes(root);
    const frames = new Map(await Promise.all(order.map(async node => [node.id, await refs.get(node.id)?.measure()] as const)));
    if (p.value !== root || !p.s.current()) return;
    // The deepest containing and/or panel wins, even when it is still empty.
    for (const group of order.reverse()) {
      const frame = frames.get(group.id);
      if (!frame || !group.values) continue;
      const { pagePosition, bounds: { size } } = frame;
      if (x < pagePosition.x || x >= pagePosition.x + size.width || y < pagePosition.y || y >= pagePosition.y + size.height) continue;
      const index = group.values.filter(child => {
        const rect = frames.get(child.id);
        return child.id !== id && rect && y >= rect.pagePosition.y + rect.bounds.size.height / 2;
      }).length;
      update(moveCondition(root, id, group.id, index));
      break;
    }
  }
  return { refs, roles, drop, locked: () => p.locked, edit: (node: Formula) => update(replace(p.value, node.id, () => node)) };
}

function Node(p: { tree: ReturnType<typeof formulaTree>; node: Formula; test: string; nested?: boolean; remove?(): void }) {
  const tree = p.tree;
  const id = p.node.id;
  const x = createAnimatedValue(0);
  const y = createAnimatedValue(0);
  const dragging = signal(false);
  const modify = (patch: Partial<Formula>) => tree.edit({ ...p.node, ...patch });
  const label = () => conditions[p.node.type] ?? p.node.type;
  let view: ViewRef;
  cleanup(() => { if (tree.refs.get(id) === view) tree.refs.delete(id); });
  return <View ref={ref => { view = ref; tree.refs.set(id, ref); }}
    style={[fade(), { gap: 12, padding: p.nested ? 12 : 0, borderWidth: p.nested ? 2 : 0, borderColor: colors().divider,
      borderRadius: 8, translate: [x, y], zIndex: dragging() ? 4 : 0, opacity: dragging() ? 0.8 : 1 }]}
    hoverStyle={{ borderColor: colors().accent }}>
    <View style={[row, { gap: 6 }]}>
      <View style={{ flex: 1 }}>
        <Choice id={p.test} label="条件" hiddenLabel options={conditions} disabled={tree.locked()} value={p.node.type}
          change={type => tree.edit(condition(type, id))} />
      </View>
      <If when={p.remove}>
        <View testID={p.test + "-move"} accessibilityLabel="移动" style={{ cursor: "move", padding: 6 }}
          pan={{ x, y }} disabled={tree.locked()} onPanStart={() => dragging.set(true)} onPanEnd={e => {
            dragging.set(false); x.set(0); y.set(0); void tree.drop(e, id);
          }}>
          <Icon name="menu-2" size={16} />
        </View>
        <Tool testID={p.test + "-delete"} label="删除" icon="x" disabled={tree.locked()} onPress={() => p.remove?.()} />
      </If>
    </View>
    <If when={p.node.type === "and" || p.node.type === "or"}>
      <Each of={p.node.values ?? []} key={child => child.id}>{(child, index) =>
        <Node tree={tree} node={child()} test={p.test + "-" + index()} nested
          remove={() => modify({ values: p.node.values!.filter(c => c.id !== child().id) })} />
      }</Each>
      <Button round label="添加" icon="plus" testID={p.test + "-add"} disabled={tree.locked()}
        style={{ alignSelf: "center" }} onPress={() => modify({ values: [...(p.node.values ?? []), condition()] })} />
    </If>
    <If when={p.node.type === "not" && typeof p.node.value === "object" ? p.node.value : null}>{child =>
      <Node nested tree={tree} node={child()} test={p.test + "-not"} />
    }</If>
    <If when={p.node.type === "createdLessThan" || p.node.type === "createdMoreThan"}>
      <RoleNumber id={p.test + "-sec"} label={label()} value={p.node.sec!} change={sec => modify({ sec })} suffix="sec" locked={tree.locked()} />
    </If>
    <If when={p.node.type.endsWith("ThanOrEq")}>
      <RoleNumber id={p.test + "-value"} label={label()} value={Number(p.node.value)} change={value => modify({ value })} locked={tree.locked()} />
    </If>
    <If when={p.node.type === "roleAssignedTo"}>
      <Choice id={p.test + "-role"} label={label()} hiddenLabel value={p.node.roleId || null} options={tree.roles.value() ?? {}}
        disabled={tree.locked()} change={roleId => modify({ roleId })} />
    </If>
  </View>;
}

export function RoleFormula(p: Editor) {
  const tree = formulaTree(p);
  return <View style={{ gap: 8 }}>
    <Status source={tree.roles} />
    <Node tree={tree} node={p.value} test="role-condition-root" />
  </View>;
}
