import { syncStepUpExpiry } from "@/components/auth/stepUpStore";
import { api, setStepUpHandler } from "@/lib/http";

/**
 * 全局 2FA 二次验证弹窗。
 *
 * 服务器对安装、导入、远程文件修改等敏感操作要求 2FA 二次验证（有效 5 分钟）。
 * 请求层（http.ts 的 stepUp 选项、rpc2 的 call）遇到 "2FA code is required"
 * 时调用 requestStepUp()：弹出验证框，验证成功后原请求重试一次。
 * 同时发起的多个请求共用一个弹窗（StepUpPromptHost 负责显示）。
 */

export type PendingStepUp = { promise: Promise<boolean>; resolve: (verified: boolean) => void };

let pending: PendingStepUp | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export const subscribeStepUpPrompt = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getPendingStepUp = () => pending;

export function settleStepUp(target: PendingStepUp | null, verified: boolean) {
  if (!target || pending !== target) return;
  pending = null;
  emit();
  target.resolve(verified);
}

/** 弹出验证框；验证成功返回 true，取消返回 false */
export function requestStepUp(): Promise<boolean> {
  if (pending) return pending.promise;
  let resolve!: (verified: boolean) => void;
  const promise = new Promise<boolean>((done) => {
    resolve = done;
  });
  pending = { promise, resolve };
  emit();
  return promise;
}

setStepUpHandler(requestStepUp);

/**
 * 浏览器自己发起的请求（下载链接、XHR 上传）无法在失败后重试，
 * 在发起前确认二次验证仍然有效；未启用 2FA 时直接返回 true。
 */
export async function ensureStepUp(): Promise<boolean> {
  try {
    const status = await api.getData<{ enabled?: boolean; step_up_expires_at?: string | null }>(
      "/api/admin/2fa/status",
    );
    if (!status?.enabled) return true;
    const expiresAt = status.step_up_expires_at ? Date.parse(status.step_up_expires_at) : 0;
    if (Number.isFinite(expiresAt) && expiresAt - Date.now() > 15_000) {
      syncStepUpExpiry(status.step_up_expires_at);
      return true;
    }
  } catch {
    // 状态查询失败时交给服务器判断
    return true;
  }
  return requestStepUp();
}
