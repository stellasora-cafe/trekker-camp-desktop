// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";

export type Formula = {
  id: string; type: string; sec?: number; roleId?: string; value?: number | Formula; values?: Formula[];
};
export type RolePolicy = { value: unknown; priority: number; useDefault: boolean };
export type Policies = Record<string, RolePolicy>;
export type RoleDraft = {
  name: string; description: string; color: string | null; iconUrl: string | null; displayOrder: number;
  target: "manual" | "conditional"; condFormula: Formula; isAdministrator: boolean; isModerator: boolean;
  isPublic: boolean; isExplorable: boolean; asBadge: boolean; canEditMembersByModerator: boolean;
  preserveAssignmentOnMoveAccount: boolean; policies: Policies;
};
export type Defaults = { policies: Record<string, unknown>; maxFileSize: number };

// Keep the same time and per-process counter layout as the Web formula editor.
let counter = Math.floor(Math.random() * 10000);
function nextId() {
  return Math.max(0, Date.now() - 946684800000).toString(36).padStart(8, "0") +
    (++counter).toString(36).padStart(2, "0").slice(-2);
}

export function condition(type = "isLocal", id = nextId()): Formula {
  if (type === "and" || type === "or") return { id, type, values: [] };
  if (type === "not") return { id, type, value: condition() };
  if (type === "roleAssignedTo") return { id, type, roleId: "" };
  if (type === "createdLessThan" || type === "createdMoreThan") return { id, type, sec: 86400 };
  if (type.endsWith("ThanOrEq")) return { id, type, value: 10 };
  return { id, type };
}

export function newRole(): RoleDraft {
  return {
    name: "New Role", description: "", color: null, iconUrl: null, displayOrder: 0, target: "manual",
    condFormula: condition(), isAdministrator: false, isModerator: false, isPublic: false,
    isExplorable: false, asBadge: false, canEditMembersByModerator: false,
    preserveAssignmentOnMoveAccount: false, policies: {},
  };
}

export function fillPolicies(policies: Policies, defaults: Record<string, unknown>): Policies {
  const result = { ...policies };
  for (const [key, value] of Object.entries(defaults)) {
    if (result[key] == null) result[key] = { useDefault: true, priority: 0, value };
  }
  return result;
}

export function createAdminRoles(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  return {
    async defaults(): Promise<Defaults> {
      const { policies, maxFileSize } = await call<Defaults>("meta", { detail: false });
      if (!policies || typeof policies !== "object") throw new CampError("BAD_RESPONSE");
      return { policies, maxFileSize };
    },
    saveDefaults: (policies: Record<string, unknown>) => call<void>("admin/roles/update-default-policies", { policies }),
    async manual() {
      const roles = await call<{ id: string; name: string; target: string }[]>("admin/roles/list", { limit: 30 });
      return Object.fromEntries(roles.filter(r => r.target === "manual").map(r => [r.id, r.name]));
    },
    async read(roleId: string): Promise<RoleDraft> {
      const data = await call<RoleDraft & { id: string }>("admin/roles/show", { roleId });
      if (data?.id !== roleId) throw new CampError("BAD_RESPONSE");
      const { name, description, color, iconUrl, displayOrder, target, condFormula, isAdministrator,
        isModerator, isPublic, isExplorable, asBadge, canEditMembersByModerator,
        preserveAssignmentOnMoveAccount, policies } = data;
      return { name, description, color, iconUrl, displayOrder, target, condFormula, isAdministrator,
        isModerator, isPublic, isExplorable, asBadge, canEditMembersByModerator,
        preserveAssignmentOnMoveAccount, policies };
    },
    async save(role: RoleDraft, roleId?: string): Promise<string> {
      const data = { ...role, color: role.color || null, iconUrl: role.iconUrl || null };
      if (roleId) {
        await call<void>("admin/roles/update", { roleId, ...data });
        return roleId;
      }
      const created = await call<{ id: string }>("admin/roles/create", data);
      if (!created?.id) throw new CampError("BAD_RESPONSE");
      return created.id;
    },
  };
}
