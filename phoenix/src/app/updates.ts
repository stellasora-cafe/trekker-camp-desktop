// SPDX-License-Identifier: Apache-2.0

import { signal } from "nsh";
import * as native from "nsh/updater";
import type { UpdateState } from "./model";

type Updater = Pick<typeof native, "checkForPackage" | "downloadPackage" | "restartToPackage" | "shellInfo">;

export function packageFeed(origin: string): string {
  return origin === "http://localhost:3000"
    ? "http://127.0.0.1:30281/latest.json"
    : "https://camp.stellasora.cafe/_desktop/phoenix/latest.json";
}

// Only the signed TSX/asset package changes. The installed launcher owns the
// two trust anchors, verifies the trial and rolls it back if startup fails.
export function createUpdates(beforeRestart: () => Promise<boolean>, updater: Updater = native) {
  const state = signal<UpdateState>({ stage: "idle", message: "检查前端更新" });
  let busy = false;
  let ready = false;

  async function download(): Promise<void> {
    const { version } = state();
    state.set({ stage: "downloading", version, message: "正在下载并验证更新", progress: 0 });
    try {
      await updater.downloadPackage(({ received, total }) => {
        state.set({ stage: "downloading", version, message: "正在下载并验证更新",
          progress: total ? Math.min(1, received / total) : undefined });
      });
      ready = true;
      state.set({ stage: "ready", version, message: "新版本已就绪，将在下次启动时生效。" });
    } catch {
      state.set({ stage: "error", message: "更新未通过下载或校验。已保留当前版本，可重新检查。" });
    }
  }

  async function check(origin: string, background = false): Promise<void> {
    if (busy || ready || (background && state().stage === "available")) return;
    const previous = state();
    busy = true;
    try {
      if (!updater.shellInfo().packages) {
        if (!background) state.set({ stage: "idle", message: "请在独立体验包中检查前端更新" });
        return;
      }
      if (!background) state.set({ stage: "checking", message: "正在检查前端更新" });
      const result = await updater.checkForPackage({ url: packageFeed(origin), locale: "zh-CN" });
      if (!result) {
        if (!background || previous.stage === "error") state.set({ stage: "current", message: "当前已是最新版本" });
        return;
      }
      const version = result.version + " (" + result.build + ")";
      state.set({ stage: "available", version, message: "有新的前端版本 " + version });
      if (background) await download();
    } catch {
      if (!background) state.set({ stage: "error", message: "暂时无法验证更新清单，请稍后重试" });
    } finally {
      busy = false;
    }
  }

  async function apply(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      if (state().stage === "available") await download();
      else if (ready && await beforeRestart()) {
        await updater.restartToPackage();
      }
    } catch {
      state.set({ ...state(), message: "更新已保存，请退出后重新打开" });
    } finally {
      busy = false;
    }
  }

  return { update: state, check, applyUpdate: apply };
}
