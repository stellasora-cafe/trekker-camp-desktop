// SPDX-FileCopyrightText: syuilo and misskey-project
// SPDX-FileCopyrightText: trekker-camp contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { CampError } from "./errors";

export const systemEvents = [
  "abuseReport", "abuseReportResolved", "userCreated", "inactiveModeratorsWarning", "inactiveModeratorsInvitationOnlyChanged",
] as const;
export type SystemEvent = typeof systemEvents[number];
export type WebhookDraft = { name: string; url: string; secret: string; isActive: boolean; on: SystemEvent[] };
export type WebhookRow = { id: string; name: string; url: string; isActive: boolean; latestStatus: number | null; latestSentAt: string | null };
export type Moderator = { id: string; username: string; name?: string | null };
export type RecipientMethod = "email" | "webhook";
export type RecipientDraft = { name: string; method: RecipientMethod; isActive: boolean; userId?: string; systemWebhookId?: string };
export type Recipient = RecipientDraft & { id: string; user?: Moderator; systemWebhook?: { id: string; name: string } };

const hooks = "admin/system-webhook/";
const recipients = "admin/abuse-report/notification-recipient/";

export function newWebhook(): WebhookDraft {
  return { name: "", url: "", secret: "", isActive: true, on: [...systemEvents] };
}

function person({ id, name, username }: Moderator): Moderator {
  return { id, name, username };
}

function recipientFields(data: RecipientDraft) {
  const { isActive, name, method, userId, systemWebhookId } = data;
  return { isActive, name, method, ...(method === "email" ? { userId } : { systemWebhookId }) };
}

function hookFields(data: WebhookDraft) {
  const { name, isActive, url, secret } = data;
  return { name, isActive, url, secret, on: systemEvents.filter(event => data.on.includes(event)) };
}

export function createAdminWebhooks(call: <T>(endpoint: string, body?: object) => Promise<T>) {
  return {
    async list(): Promise<WebhookRow[]> {
      const rows = await call<WebhookRow[]>(hooks + "list", {});
      // List endpoints include webhook secrets. Keep those only in the explicit edit form.
      return rows.map(({ id, name, url, isActive, latestStatus, latestSentAt }) =>
        ({ id, name, url, isActive, latestStatus, latestSentAt }));
    },
    async show(id: string): Promise<WebhookDraft> {
      const data = await call<WebhookDraft & { id: string }>(hooks + "show", { id });
      if (data?.id !== id) throw new CampError("BAD_RESPONSE");
      return hookFields(data);
    },
    async save(data: WebhookDraft, id?: string) {
      const fields = hookFields(data);
      const result = await call<{ id: string }>(hooks + (id ? "update" : "create"), id ? { id, ...fields } : fields);
      if (!result?.id || (id && result.id !== id)) throw new CampError("BAD_RESPONSE");
      return result.id;
    },
    remove: (id: string) => call<void>(hooks + "delete", { id }),
    test: (webhookId: string, type: SystemEvent, data: WebhookDraft) =>
      call<void>(hooks + "test", { webhookId, type, override: { secret: data.secret, url: data.url } }),
    async recipients(): Promise<Recipient[]> {
      const rows = await call<Recipient[]>(recipients + "list", { method: ["email", "webhook"] });
      return rows.map(item => ({
        id: item.id, ...recipientFields(item),
        user: item.user ? person(item.user) : undefined,
        systemWebhook: item.systemWebhook ? { id: item.systemWebhook.id, name: item.systemWebhook.name } : undefined,
      })).sort((a, b) => (a.method + a.id).localeCompare(b.method + b.id));
    },
    async recipient(id: string) {
      const data = await call<Recipient>(recipients + "show", { id });
      if (data?.id !== id) throw new CampError("BAD_RESPONSE");
      return recipientFields(data);
    },
    saveRecipient(data: RecipientDraft, id?: string) {
      const fields = recipientFields(data);
      return call<void>(recipients + (id ? "update" : "create"), id ? { id, ...fields } : fields);
    },
    removeRecipient: (id: string) => call<void>(recipients + "delete", { id }),
    async moderators(active: () => boolean) {
      const result = new Map<string, Moderator>();
      let offset = 0;
      while (active()) {
        const users = await call<Moderator[]>("admin/show-users", { limit: 100, state: "adminOrModerator", origin: "local", offset });
        const before = result.size;
        for (const user of users) result.set(user.id, person(user));
        if (before === result.size) break;
        offset += users.length;
      }
      return [...result.values()];
    },
  };
}
