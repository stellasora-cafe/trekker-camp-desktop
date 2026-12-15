// SPDX-License-Identifier: Apache-2.0

const messages: Record<string, string> = {
  INVALID_ORIGIN: "站点地址无效。请使用 HTTPS 或本机测试地址。",
  CLIENT_UPDATE_REQUIRED: "此版本与营地不兼容，请升级 Phoenix 后重试。",
  MAINTENANCE: "营地正在维护，请稍后重试。",
  NETWORK: "暂时无法连接营地，请检查网络后重试。",
  TIMEOUT: "连接超时，请重试。",
  CANCELLED: "操作已取消。",
  BAD_RESPONSE: "营地返回的数据不完整，请稍后重试。",
  REDIRECT: "营地请求被重定向，已停止访问。",
  AUTH_REQUIRED: "请先登录。",
  AUTH_DENIED: "浏览器授权已拒绝，可以重新登录。",
  AUTH_EXPIRED: "本次授权已过期，请重新登录。",
  BROWSER_FAILED: "无法打开浏览器，请检查默认浏览器后重试。",
  SESSION_REVOKED: "本设备的登录已失效，请重新授权。",
  VAULT_READ_FAILED: "无法读取本机登录凭据，请重新授权。",
  VAULT_SAVE_FAILED: "无法保存登录凭据，重启后需要重新授权。",
  VAULT_CLEAR_FAILED: "本机登录凭据清理失败，请在登录设备中撤销此设备。",
  RATE_LIMIT_EXCEEDED: "操作频繁，请稍后重试。",
  ACCESS_DENIED: "暂时没有权限执行此操作。",
  LTL_DISABLED: "当前账号没有查看本地时间线的权限。",
  NO_SUCH_NOTE: "帖子已删除或不可见。",
  NO_SUCH_REPLY_TARGET: "回复的帖子已删除或不可见。",
  CANNOT_REPLY_TO_INVISIBLE_NOTE: "无法回复不可见的帖子。",
  CANNOT_REPLY_TO_PURE_RENOTE: "请选择原帖进行回复。",
  CANNOT_REPLY_TO_SPECIFIED_VISIBILITY_NOTE_WITH_EXTENDED_VISIBILITY: "回复范围不能超过原帖。",
  CANNOT_RENOTE_DUE_TO_VISIBILITY: "该帖的可见范围不允许转发。",
  ALREADY_REACTED: "已经回应过此帖。",
  NOT_REACTED: "此回应已撤回。",
  NO_POLL: "该帖没有投票。",
  INVALID_POLL: "请填写 2 至 10 个不同选项，每个选项限 50 个字。",
  INVALID_CHOICE: "投票选项已失效。",
  ALREADY_VOTED: "你已投过票。",
  ALREADY_EXPIRED: "投票已截止。",
  NO_SUCH_FILE: "附件已失效，请重新上传。",
  NO_FREE_SPACE: "网盘空间不足。",
  MAX_FILE_SIZE_EXCEEDED: "图片超出可上传的大小。",
  UNALLOWED_FILE_TYPE: "不支持这种文件类型。",
  SUBMISSION_UNKNOWN: "发送失败",
  SUBMIT_BUSY: "正在发送，请稍候。",
  EMPTY_NOTE: "请填写正文或添加图片。",
  NO_RECIPIENTS: "请指定可见的旅人。",
};

export class CampError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfter?: number;

  constructor(code: string, status = 0, retryAfter?: number) {
    const message = Object.hasOwn(messages, code) ? messages[code] : "营地请求失败，请稍后重试。";
    super(status === 429 && retryAfter ? `操作频繁，请 ${retryAfter} 秒后重试。` : message);
    this.name = "CampError";
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function assertActive(signal: AbortSignal): void {
  if (signal.aborted) throw new CampError("CANCELLED");
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    assertActive(signal);
    const cancel = () => {
      clearTimeout(timer);
      reject(new CampError("CANCELLED"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
