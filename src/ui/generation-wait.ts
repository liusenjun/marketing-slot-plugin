// User-approved thresholds; these are prompts, not operation timeouts.
export function generationWaitHint(elapsedMs: number, waitingForHost: boolean): string {
  if (elapsedMs < 10_000) return "";
  if (elapsedMs < 30_000) return "这一步需要多一点时间，请稍候…";
  if (elapsedMs < 120_000) return waitingForHost
    ? "正在等待设计工具返回处理结果…"
    : "这一步尚未完成，请稍候…";
  return "这一步等待较久，已完成的内容会保留，请继续等待…";
}
