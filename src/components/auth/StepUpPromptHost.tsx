import React from "react";
import { StepUpVerifyDialog } from "@/components/auth/TwoFactorStepUp";
import { getPendingStepUp, settleStepUp, subscribeStepUpPrompt } from "@/components/auth/stepUpPrompt";

/** 挂在应用根部，显示 requestStepUp() 发起的 2FA 二次验证框 */
export function StepUpPromptHost() {
  const current = React.useSyncExternalStore(subscribeStepUpPrompt, getPendingStepUp, () => null);
  return (
    <StepUpVerifyDialog
      open={current !== null}
      onOpenChange={(open) => {
        // 验证成功时对话框先关闭再调用 onVerified，所以取消延后一拍判断
        if (!open) queueMicrotask(() => settleStepUp(current, false));
      }}
      onVerified={() => settleStepUp(current, true)}
    />
  );
}
