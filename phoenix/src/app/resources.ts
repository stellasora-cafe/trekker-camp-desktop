// SPDX-License-Identifier: Apache-2.0

import { platform, registerFont, signal } from "nsh";
import { prefetchMedia, STATIC_IMAGE_WINDOW } from "../ui/media";
import type { CampClient, ResourceUpdate, Site as RemoteSite } from "../camp/types";
import type { Site } from "./model";

export const LOCAL = "http://localhost:3000";
export const CAMP = "https://camp.stellasora.cafe";
const FONT_PATH = "/client-assets/camp/fonts/misans-v1/";
const icon = "/client-assets/trekker-camp/branding/app-icon-192-v1.png";
const fallback = platform.os === "windows" ? "Microsoft YaHei UI" : platform.os === "macos" ? "PingFang SC" : "sans-serif";

export function staticUrl(origin: string, source: string, revision: string): string {
  if (!source) return "";
  const url = new URL(source, origin);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
  if (revision && url.origin === origin && /^\/(?:client-assets|static-assets)\//.test(url.pathname)) {
    url.searchParams.set("camp-revision", revision);
  }
  return url.href;
}

function isNewer(next: string, last: string): boolean {
  if (!/^\d+$/.test(next)) return false;
  return next.length === last.length ? next > last : next.length > last.length;
}

type ResourceClient = Pick<CampClient, "origin" | "site" | "resources">;
type FontLoad = { version: string; loaded: Set<string>; running?: Promise<void> };

export function createResources(loadFont = registerFont, prefetch = prefetchMedia) {
  const fontFamily = signal(fallback);
  const active = signal("");
  const versions = signal(new Map<string, string>());
  const remote = signal<RemoteSite | null>(null);
  let current: ResourceClient;
  let revision = "";
  let resetAll = "";
  let metadataRequest = 0;
  let validation = 0;
  let session = 0;
  let fontJob: FontLoad | undefined;
  const images = new Map<string, string>();
  const pending = new Map<string, string>();
  // Only revalidate recently used static resources. A previously evicted
  // path still gets the latest version when a page asks for it again.
  const asset = (path: string): string => {
    try {
      const origin = active();
      if (!origin) return "";
      const url = new URL(path, origin);
      if (url.origin === origin && url.pathname.startsWith("/client-assets/sounds/")) return staticUrl(origin, path, revision);
      if (url.origin === origin && /^\/(client-assets|static-assets)\//.test(url.pathname)) {
        images.delete(url.pathname);
        images.set(url.pathname, path);
        if (images.size > STATIC_IMAGE_WINDOW) {
          const evicted = images.keys().next().value!;
          images.delete(evicted);
          pending.delete(evicted);
        }
      }
      return staticUrl(origin, path, versions().get(url.pathname) ?? resetAll);
    } catch { return ""; }
  };

  async function loadWeights(origin: string, job: FontLoad): Promise<void> {
    for (const name of ["Regular", "Medium", "Semibold", "Bold"]) {
      if (job !== fontJob) return;
      if (job.loaded.has(name)) continue;
      try {
        const url = staticUrl(origin, FONT_PATH + "MiSans-" + name + ".woff2", job.version);
        const loaded = await loadFont(url);
        if (job !== fontJob) return;
        job.loaded.add(name);
        if (name === "Regular") fontFamily.set(loaded.family);
      } catch {
        // Offline at launch: retry the missing weights on the next refresh.
        if (name === "Regular") return;
      }
    }
  }

  function fonts(version: string) {
    // Native registration lasts for the process. Reuse the same weights
    // across login/logout, even when a request is still in flight.
    if (fontJob?.version !== version) fontJob = { version, loaded: new Set() };
    const job = fontJob;
    if (job.loaded.size < 4 && !job.running) {
      job.running = loadWeights(current.origin, job).finally(() => { job.running = undefined; });
    }
  }

  const site = (): Site => {
    const data = remote();
    const stats = data?.meta.clientOptions?.showActivitiesForVisitor === false ? null : data?.stats;
    return {
      name: data?.meta.name || "旅人营地",
      version: data?.meta.version, themeColor: data?.meta.themeColor,
      defaultLightTheme: data?.meta.defaultLightTheme, defaultDarkTheme: data?.meta.defaultDarkTheme,
      tosUrl: data?.meta.tosUrl, privacyPolicyUrl: data?.meta.privacyPolicyUrl, impressumUrl: data?.meta.impressumUrl,
      description: data?.meta.description || "《星塔旅人》中文社区，在这里分享你的冒险与日常。",
      iconUrl: asset(data?.meta.iconUrl || icon),
      backgroundImageUrl: asset(data?.meta.backgroundImageUrl || ""),
      showActivitiesForVisitor: !!data && data.meta.clientOptions?.showActivitiesForVisitor !== false,
      showTimelineForVisitor: !!data && data.meta.policies?.ltlAvailable !== false &&
        data.meta.clientOptions?.showTimelineForVisitor !== false,
      usersCount: stats?.originalUsersCount ?? stats?.usersCount ?? null,
      notesCount: stats?.originalNotesCount ?? stats?.notesCount ?? null,
      registrationOpen: !data?.meta.disableRegistration,
      enablePhoneVerification: data?.meta.enablePhoneVerification,
      maxNoteTextLength: data?.meta.maxNoteTextLength || 3000,
    };
  };

  async function metadata(client: ResourceClient) {
    const request = ++metadataRequest;
    const result = await client.site();
    if (current === client && request === metadataRequest) remote.set(result);
  }

  async function update({ revision: next, paths }: ResourceUpdate) {
    const retry = next === revision && !!next;
    if (!retry && !isNewer(next, revision)) return;
    const client = current;
    const first = !revision;
    revision = next;
    if (retry) {
      if (fontJob) fonts(fontJob.version);
      if (!pending.size) return;
    } else {
      const changed = paths.length ? new Set(paths) : undefined;
      if (first || !changed || paths.some(path => path.startsWith(FONT_PATH))) fonts(next);
      if (!first) {
        for (const path of images.keys()) if (!changed || changed.has(path)) pending.set(path, next);
      }
    }
    // Keep outstanding paths across overlapping notifications. Every new
    // request reuses in-flight prefetches and preserves the last good image.
    const request = ++validation;
    const previous = versions();
    const entries = new Map<string, string>();
    for (const path of images.keys()) entries.set(path, previous.get(path) ?? resetAll);
    const checks = await Promise.all(Array.from(pending, async ([path, version]) => {
      try {
        await prefetch(staticUrl(client.origin, images.get(path) ?? path, version));
        return { path, version };
      } catch { return null; }
    }));
    if (request !== validation || current !== client || revision !== next) return;
    for (const check of checks) {
      if (check && pending.get(check.path) === check.version) {
        entries.set(check.path, check.version);
        pending.delete(check.path);
      }
    }
    resetAll = next;
    if (first) entries.clear();
    versions.set(entries);
    if (!first && !retry) await metadata(client).catch(() => {});
  }

  function refresh() {
    const client = current;
    const run = session;
    return client.resources().then(result => {
      if (run === session) return update({ revision: result.revision, paths: [] });
    });
  }

  function start(client: ResourceClient) {
    current = client;
    const run = ++session;
    validation++;
    if (active() !== client.origin) {
      fontJob = undefined;
      fontFamily.set(fallback);
    }
    active.set(client.origin);
    images.clear();
    pending.clear();
    remote.set(null);
    versions.set(new Map());
    revision = resetAll = "";
    void refresh().catch(() => {
      if (run === session && !revision && !fontJob) fonts("");
    });
    return metadata(client);
  }
  return { asset, site, fontFamily, start, refresh, update, refreshSite: () => metadata(current) };
}
