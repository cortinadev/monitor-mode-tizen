/**
 * A MonitorPlatform whose every call is scripted, for SourceController unit tests.
 *
 * Calls settle through timers (fake in the tests), so ordering is deterministic. The object also
 * keeps a tiny model of the TV: `tvInput` changes when a selectInput call completes, even if the
 * controller has stopped waiting for it, because a platform call cannot be cancelled. Whether the
 * real TV behaves like that after a timeout is a hypothesis.
 */
import {
  PlatformError,
  type DeviceInfo,
  type InputSource,
  type MonitorPlatform,
  type SignalState,
  type SourceId,
  type VideoInfo,
  type WindowRect,
} from '../../app/src/platform/contracts';

export type AsyncMethod =
  | 'listInputs'
  | 'showVideo'
  | 'selectInput'
  | 'getActiveInput'
  | 'getSignal'
  | 'getVideoInfo'
  | 'getDeviceInfo'
  | 'getWindowRect'
  | 'disableScreenSaver'
  | 'openNativeViewer';

export type Plan =
  /** Resolves after `afterMs` (0 by default) with the value of the TV model at that moment. */
  | { kind: 'ok'; afterMs?: number }
  | { kind: 'reject'; error: unknown; afterMs?: number }
  /** The method throws synchronously instead of returning a promise. */
  | { kind: 'throw'; error: Error }
  /** Never settles unless the test calls `finish` on the record. */
  | { kind: 'hang' };

export const OK: Plan = { kind: 'ok' };
export const HANG: Plan = { kind: 'hang' };

export function ok(afterMs: number): Plan {
  return { kind: 'ok', afterMs };
}

export function reject(error: unknown, afterMs = 0): Plan {
  return { kind: 'reject', error, afterMs };
}

export function nativeError(
  operation: string,
  nativeName = 'UnknownError',
  code: PlatformError['code'] = 'unknown',
): PlatformError {
  return new PlatformError(code, operation, `${nativeName} (scripted)`, nativeName);
}

export interface CallRecord {
  readonly method: AsyncMethod;
  readonly args: readonly unknown[];
  readonly at: number;
  settled: boolean;
  settledAt: number | null;
  /** Completes a hanging call, late if the controller already gave up on it. */
  finish(outcome?: { error: unknown }): void;
}

export function input(port: number, connected = true): InputSource {
  return { id: `HDMI:${port}`, port, connected };
}

export class ScriptedPlatform implements MonitorPlatform {
  readonly kind = 'mock';
  inputs: InputSource[] = [input(1), input(2), input(3, false)];
  /** What the TV shows in its video window (physical state). */
  tvInput: SourceId | null = null;
  shown = false;
  signal: SignalState = 'present';
  video: VideoInfo | null = { width: 3840, height: 2160, reportedHz: 60, rawFrequency: 60 };
  rect: WindowRect = { requested: ['0px', '0px', '1920px', '1080px'], effective: ['0px', '0px', '1920px', '1080px'] };
  device: DeviceInfo = { tizenVersion: '9.0', chromiumVersion: '120.0.6099.5', model: null, firmware: null };

  readonly calls: CallRecord[] = [];
  readonly listeners = new Set<() => void>();
  subscribeCount = 0;
  unsubscribeCount = 0;
  subscribeThrows: Error | null = null;
  exitThrows: Error | null = null;
  exitCalls = 0;
  disposeCalls = 0;
  /** selectInput calls started on the platform and not yet completed. */
  selectInFlight = 0;
  maxSelectInFlight = 0;

  private readonly plans = new Map<AsyncMethod, Plan[]>();
  private readonly defaults = new Map<AsyncMethod, Plan>();

  /** Queues plans for the next calls to `method`; later calls use the default. */
  script(method: AsyncMethod, ...plans: Plan[]): this {
    const queue = this.plans.get(method) ?? [];
    queue.push(...plans);
    this.plans.set(method, queue);
    return this;
  }

  setDefault(method: AsyncMethod, plan: Plan): this {
    this.defaults.set(method, plan);
    return this;
  }

  callsTo(method: AsyncMethod): CallRecord[] {
    return this.calls.filter((call) => call.method === method);
  }

  /** Methods called, in order, optionally limited to some of them. */
  sequence(methods?: readonly AsyncMethod[]): string[] {
    return this.calls
      .filter((call) => methods === undefined || methods.includes(call.method))
      .map((call) => (call.method === 'selectInput' ? `selectInput(${String(call.args[0])})` : call.method));
  }

  emitVideoChange(): void {
    for (const listener of [...this.listeners]) listener();
  }

  listInputs(): Promise<InputSource[]> {
    return this.run('listInputs', [], () => this.inputs.map((item) => ({ ...item })));
  }

  showVideo(): Promise<void> {
    return this.run('showVideo', [], () => {
      this.shown = true;
    });
  }

  selectInput(id: SourceId): Promise<void> {
    this.selectInFlight += 1;
    this.maxSelectInFlight = Math.max(this.maxSelectInFlight, this.selectInFlight);
    let counted = true;
    const leave = (): void => {
      if (!counted) return;
      counted = false;
      this.selectInFlight -= 1;
    };
    try {
      return this.run(
        'selectInput',
        [id],
        () => {
          leave();
          this.tvInput = id;
        },
        leave,
      );
    } catch (error) {
      leave();
      throw error;
    }
  }

  getActiveInput(): Promise<SourceId | null> {
    return this.run('getActiveInput', [], () => this.tvInput);
  }

  getSignal(): Promise<SignalState> {
    return this.run('getSignal', [], () => this.signal);
  }

  getVideoInfo(): Promise<VideoInfo | null> {
    return this.run('getVideoInfo', [], () => this.video);
  }

  getDeviceInfo(): Promise<DeviceInfo> {
    return this.run('getDeviceInfo', [], () => this.device);
  }

  getWindowRect(): Promise<WindowRect> {
    return this.run('getWindowRect', [], () => this.rect);
  }

  disableScreenSaver(): Promise<void> {
    return this.run('disableScreenSaver', [], () => undefined);
  }

  openNativeViewer(id?: SourceId): Promise<void> {
    return this.run('openNativeViewer', [id], () => undefined);
  }

  onVideoChange(cb: () => void): () => void {
    if (this.subscribeThrows !== null) throw this.subscribeThrows;
    this.subscribeCount += 1;
    const listener = (): void => {
      cb();
    };
    this.listeners.add(listener);
    return () => {
      if (this.listeners.delete(listener)) this.unsubscribeCount += 1;
    };
  }

  exit(): void {
    this.exitCalls += 1;
    if (this.exitThrows !== null) throw this.exitThrows;
  }

  dispose(): void {
    this.disposeCalls += 1;
  }

  private nextPlan(method: AsyncMethod): Plan {
    return this.plans.get(method)?.shift() ?? this.defaults.get(method) ?? OK;
  }

  private run<T>(method: AsyncMethod, args: readonly unknown[], produce: () => T, onFail?: () => void): Promise<T> {
    const plan = this.nextPlan(method);
    if (plan.kind === 'throw') {
      this.calls.push({ method, args, at: Date.now(), settled: true, settledAt: Date.now(), finish: () => undefined });
      throw plan.error;
    }
    return new Promise<T>((resolve, rejectPromise) => {
      const record: CallRecord = {
        method,
        args,
        at: Date.now(),
        settled: false,
        settledAt: null,
        finish: (outcome) => {
          if (record.settled) return;
          record.settled = true;
          record.settledAt = Date.now();
          if (outcome === undefined) {
            resolve(produce());
          } else {
            onFail?.();
            rejectPromise(outcome.error instanceof Error ? outcome.error : new Error(String(outcome.error)));
          }
        },
      };
      this.calls.push(record);
      if (plan.kind === 'ok') {
        setTimeout(() => { record.finish(); }, plan.afterMs ?? 0);
      } else if (plan.kind === 'reject') {
        const error = plan.error;
        setTimeout(() => { record.finish({ error }); }, plan.afterMs ?? 0);
      }
    });
  }
}
