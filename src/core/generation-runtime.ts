import type { MGNode } from "../types/mg";

export interface RunEvent {
  runId: string; sequence: number; at: number; slot: string; operation: string;
  waitingForHost?: boolean;
  status: "start" | "success" | "error" | "cancelled"; elapsedMs?: number; reason?: string;
}
export class GenerationStopped extends Error {}
export interface RuntimeOptions {
  runId: string; validate?: () => boolean; onEvent?: (event: RunEvent) => void;
}
export class GenerationRuntime {
  readonly events: RunEvent[] = [];
  readonly failed = new Map<string, Error>();
  readonly listeners = new Set<() => void>();
  cancelled = false;
  reason = "已停止生成";
  private sequence = 0;
  constructor(readonly options: RuntimeOptions) {}
  record(slot: string, operation: string, status: RunEvent["status"], elapsedMs?: number, reason?: string, waitingForHost = false) {
    const event: RunEvent = { runId: this.options.runId, sequence: ++this.sequence, at: Date.now(),
      slot, operation, status, elapsedMs, reason, waitingForHost };
    this.events.push(event);
    if (this.events.length > 300) this.events.shift();
    this.options.onEvent?.(event);
  }
  cancel(reason = "已停止生成") {
    if (this.cancelled) return;
    this.cancelled = true; this.reason = reason;
    for (const listener of [...this.listeners]) listener();
  }
  check() {
    if (!this.cancelled && this.options.validate && !this.options.validate()) this.cancel("源稿或页面已变化，生成已停止");
    if (this.cancelled) throw new GenerationStopped(this.reason);
  }
  scope(slot: string): GenerationScope { this.check(); return new GenerationScope(this, slot); }
}
export class GenerationScope {
  private active = true;
  private owned = new Set<MGNode>();
  staging?: MGNode;
  constructor(readonly run: GenerationRuntime, readonly slot: string) {}
  check() {
    this.run.check();
    if (!this.active) throw new GenerationStopped("该资源位构建已结束");
  }
  async checkpoint(operation: string, waitingForHost = false) {
    this.check(); this.run.record(this.slot, operation, "start", undefined, undefined, waitingForHost);
    // Yield a macrotask, not just Promise.resolve: UI and cancel messages get a turn.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    this.check();
  }
  async wait<T>(operation: string, call: () => Promise<T>, key?: string, disposeLate?: (value: T) => void): Promise<T> {
    await this.checkpoint(operation, true);
    if (key && this.run.failed.has(key)) throw this.run.failed.get(key)!;
    const started = Date.now();
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error, value?: T) => {
        if (settled) return;
        settled = true; this.run.listeners.delete(stop);
        this.run.record(this.slot, operation, error instanceof GenerationStopped ? "cancelled" : error ? "error" : "success",
          Date.now() - started, error?.message);
        if (error) {
          if (key && !(error instanceof GenerationStopped)) this.run.failed.set(key, error);
          reject(error);
        } else resolve(value as T);
      };
      const stop = () => finish(new GenerationStopped(this.run.reason));
      this.run.listeners.add(stop);
      let pending: Promise<T>;
      try { this.check(); pending = call(); }
      catch (error) { finish(error instanceof Error ? error : Error(String(error))); return; }
      Promise.resolve(pending).then(value => {
        if (settled) { try { disposeLate?.(value); } catch { /* only a late, newly created result */ } return; }
        try { this.check(); finish(undefined, value); }
        catch (error) { try { disposeLate?.(value); } catch { /* cleanup must not leak a rejection */ }
          finish(error as Error); }
      }, error => finish(error instanceof Error ? error : Error(String(error))));
    });
  }
  track<T extends MGNode>(node: T): T {
    this.owned.add(node);
    if (this.staging && node !== this.staging && (!node.parent || node.parent.type === "PAGE")) {
      const transform = node.relativeTransform?.map(row => [...row]) as MGNode["relativeTransform"];
      this.staging.appendChild(node);
      if (transform) node.relativeTransform = transform;
    }
    return node;
  }
  finish(keep?: MGNode) {
    this.active = false;
    const belongsToOutput = (node: MGNode) => {
      for (let p: MGNode | null | undefined = node; p; p = p.parent) if (p === keep) return true;
      return false;
    };
    let failed = false;
    for (const node of [...this.owned].reverse()) {
      if (!node.removed && !belongsToOutput(node)) { try { node.remove?.(); } catch { failed = true; } }
    }
    if (this.staging && !this.staging.removed) { try { this.staging.remove?.(); } catch { failed = true; } }
    this.owned.clear();
    if (failed) { this.run.cancel("临时图层清理失败，已停止后续生成"); throw new GenerationStopped(this.run.reason); }
  }
}
export function hostOperation<T>(scope: GenerationScope | undefined, label: string, call: () => Promise<T>, key?: string,
  disposeLate?: (value: T) => void): Promise<T> {
  return scope ? scope.wait(label, call, key, disposeLate) : call();
}
