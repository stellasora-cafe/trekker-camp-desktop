// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";
import { parseRegistryValue } from "./registry";
import type { IconName } from "../ui/tabler";

export type ServerField = {
  key: string; label: string; note?: string; when?: string;
  type?: "toggle" | "number" | "lines" | "area" | "range" | "secret" | "radio" | "color" | "select";
  min?: number; max?: number; step?: number; choices?: Record<string, string>;
};
export type ServerGroup = {
  id: string; label?: string; icon?: IconName; note?: string; open?: boolean;
  mode?: "immediate" | "save" | "footer"; fields: ServerField[];
};
export type SettingsValue = string | boolean | number | null;
export type SettingsValues = Record<string, SettingsValue>;
type Meta = Record<string, unknown>;
const sensitivity = ["veryLow", "low", "medium", "high", "veryHigh"];
const optionalBranding = new Set(["themeColor", "defaultLightTheme", "defaultDarkTheme", "infoImageUrl",
  "notFoundImageUrl", "serverErrorImageUrl", "repositoryUrl", "feedbackUrl"]);
const clientOptions = { entrancePageStyle: "classic", showTimelineForVisitor: true, showActivitiesForVisitor: true };

function project(meta: Meta, group: ServerGroup): SettingsValues {
  const values: SettingsValues = {};
  for (const { key, type } of group.fields) {
    let value = meta[key];
    if (key === "swPublicKey") value = meta.swPublickey ?? meta.swPublicKey;
    if (group.id === "achievement") value = (meta.achievementSettings as Meta)?.[key];
    if (group.id === "branding" && Object.hasOwn(clientOptions, key)) {
      value = (meta.clientOptions as Meta)?.[key] ?? clientOptions[key as keyof typeof clientOptions];
    }
    if (type === "lines") values[key] = Array.isArray(value) ? value.join("\n") : "";
    else if (key === "accessKeySecret") values[key] = "";
    else if (key === "disableRegistration") values[key] = !value;
    else if (key === "manifestJsonOverride") {
      const raw = String(value || "{}");
      try { values[key] = JSON.stringify(JSON.parse(raw), null, "\t"); }
      catch { values[key] = raw; }
    } else if (key === "sensitiveMediaDetection" && value === "remote") values[key] = "none";
    else if (type === "range") values[key] = Math.max(0, sensitivity.indexOf(String(value)));
    else if (type === "number") values[key] = typeof value === "number" ? value : null;
    else if (type === "toggle") values[key] = value === true;
    else if (typeof value === "string") values[key] = value;
    else values[key] = ["email", "storage", "email-validation", "detection", "branding"].includes(group.id) ? null : "";
  }
  if (group.id === "storage") values.objectStoragePort = typeof meta.objectStoragePort === "number" ? meta.objectStoragePort : null;
  return values;
}

function numberValid(field: ServerField, value: SettingsValue) {
  if ((value == null || value === "") && field.key === "smtpPort") return true;
  const n = Number(value);
  return value != null && value !== "" && Number.isInteger(n) && (field.min == null || n >= field.min) &&
    (field.max == null || n <= field.max) && (!field.step || n % field.step === 0);
}

export function validFields(group: ServerGroup, values: SettingsValues) {
  return group.fields.every(field => field.type !== "number" || numberValid(field, values[field.key]));
}

export function settingsPayload(group: ServerGroup, values: SettingsValues, changed?: string): Meta {
  const data: Meta = {};
  const options: Meta = {};
  for (const field of group.fields) {
    const { key, type } = field;
    if (changed && key !== changed) continue;
    const value = values[key];
    if (type === "lines") {
      const rows = String(value).split("\n");
      data[key] = group.id === "achievement" ? [...new Set(rows.map(line => line.trim()).filter(Boolean))] : rows;
    } else if (type === "number") {
      if (!numberValid(field, value)) throw new CampError("BAD_REQUEST");
      data[key] = value == null || value === "" ? null : Number(value);
    } else if (key === "disableRegistration") data[key] = !value;
    else if (key === "accessKeySecret" && !value) continue;
    else if (key === "manifestJsonOverride") data[key] = JSON.stringify(parseRegistryValue(String(value || "{}")));
    else if (type === "range") data[key] = sensitivity[Number(value)];
    else if (group.id === "branding" && Object.hasOwn(clientOptions, key)) options[key] = value;
    else if ((key === "shortName" || (group.id === "branding" && optionalBranding.has(key))) && value === "") data[key] = null;
    else data[key] = value;
  }
  if (group.id === "achievement") return { achievementSettings: data };
  if (group.id === "branding") data.clientOptions = options;
  if (group.id === "storage") data.objectStoragePort = values.objectStoragePort;
  return data;
}

export function createAdminSettings(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  async function read(groups: ServerGroup[]) {
    const sms = groups[0]?.id === "sms";
    const meta = await call<Meta>(sms ? "admin/verification-settings" : "admin/meta");
    const fields: Record<string, SettingsValues> = {};
    for (const group of groups) fields[group.id] = project(meta, group);
    return {
      fields, hasSecret: sms && !!meta.hasAccessKeySecret,
      maintainer: groups[0]?.id === "email" && typeof meta.maintainerEmail === "string" ? meta.maintainerEmail : "",
      providesTarball: meta.providesTarball === true,
    };
  }
  return {
    read,
    async save(group: ServerGroup, values: SettingsValues, changed?: string) {
      const payload = settingsPayload(group, values, changed);
      if (group.id === "sms") {
        await call<void>("admin/update-verification-settings", payload);
        return read([group]);
      }
      await call<void>("admin/update-meta", payload);
    },
    email: (to: string) => call<void>("admin/send-email", { to, subject: "邮件发送测试", text: "这是一封旅人营地测试邮件。收到此邮件表示邮件发送配置正常。" }),
    sms: (to: string) => call<void>("admin/send-sms", { to }),
  };
}
