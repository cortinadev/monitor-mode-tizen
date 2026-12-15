/**
 * Fake `tizen` and `webapis` globals for tizen-adapter.ts, driven by fake timers.
 *
 * It models the TV as a small state machine: `setSource` changes what the MAIN window shows when
 * the platform completes it, even if the app stopped waiting for it (the call cannot be
 * cancelled). That is a hypothesis about the real TV, not documented behaviour.
 *
 * Every callback-style call answers through a `Reply`. `hang` keeps the call pending until the
 * test completes it through `pending`, which is how late callbacks are delivered.
 */
import type {
  TizenError,
  TizenErrorCallback,
  TizenGlobal,
  TizenVideoResolution,
  TizenVideoSource,
  TizenWindowRect,
  WebApisGlobal,
} from '../../app/src/platform/tizen-types';

/** Thrown synchronously like a WebAPIException. Real ones may not extend Error; see the tests. */
export class FakeWebApiException extends Error {
  constructor(name: string, message = `${name} (fake)`) {
    super(message);
    this.name = name;
  }
}

/** Error object as delivered to an error callback (WebAPIError). */
export function webApiError(name: string, message = `${name} (fake)`): TizenError {
  return { name, message };
}

export type Reply =
  | { kind: 'success'; afterMs?: number }
  | { kind: 'error'; error: TizenError; afterMs?: number }
  | { kind: 'throw'; error: unknown }
  | { kind: 'hang' };

export const SUCCESS: Reply = { kind: 'success' };
export const HANG: Reply = { kind: 'hang' };

export type CallbackApi =
  | 'getPropertyValue'
  | 'setSource'
  | 'show'
  | 'getRect'
  | 'launch'
  | 'setScreenSaver';

export interface PendingCall {
  readonly api: CallbackApi;
  readonly args: readonly unknown[];
  readonly startedAt: number;
  settled: boolean;
  succeed(): void;
  fail(error: TizenError): void;
}

export interface FakeTvOptions {
  /** Top-level `tizen` members to leave out, e.g. a TV without TV Window. */
  omit?: readonly ('tvwindow' | 'systeminfo' | 'application')[];
  /** `webapis` global: absent when webapis.js did not load. */
  webapis?: 'full' | 'none' | 'no-productinfo' | 'no-appcommon';
}

export function hdmi(port: number, signal: boolean | null = null): TizenVideoSource {
  return { type: 'HDMI', number: port, signal };
}

export class FakeTv {
  connected: TizenVideoSource[] = [hdmi(1), hdmi(2)];
  disconnected: TizenVideoSource[] = [hdmi(3), hdmi(4)];
  /** Source object currently in the MAIN window (what the screen shows). */
  active: TizenVideoSource | null = null;
  /** `signal` reported by getSource('MAIN'); null is documented as "could not be retrieved". */
  signal: boolean | null | undefined = true;
  /** Overrides getSource('MAIN') entirely when set. */
  getSourceResult: (() => TizenVideoSource | null) | null = null;
  resolution: TizenVideoResolution | null = { width: 3840, height: 2160, frequency: 60 };
  effectiveRect: TizenWindowRect = ['0px', '0px', '1920px', '1080px'];
  shownRects: (readonly string[])[] = [];
  platformVersion: unknown = '9.0';
  capabilityThrows: Error | null = null;
  model = 'QN43QN90FAT';
  realModel = 'QN43QN90F';
  firmware = 'T-PTMAKUC-0000.0';
  screenSaverOffConstant: number | undefined = 0;
  launched: string[] = [];
  exitCalls = 0;
  exitThrows: Error | null = null;
  getSourceThrows: Error | null = null;
  getVideoResolutionThrows: Error | null = null;
  addListenerThrows: Error | null = null;
  removeListenerThrows: Error | null = null;

  readonly calls: { api: string; args: readonly unknown[]; at: number }[] = [];
  readonly pending: PendingCall[] = [];
  readonly resolutionListeners = new Map<number, (resolution: TizenVideoResolution, type: string) => void>();
  readonly removedListenerIds: number[] = [];
  /** setSource calls the platform has started and not yet completed. */
  setSourceInFlight = 0;
  maxSetSourceInFlight = 0;

  private readonly replies = new Map<CallbackApi, Reply[]>();
  private readonly defaults = new Map<CallbackApi, Reply>();
  private nextListenerId = 1;
  private readonly options: FakeTvOptions;

  constructor(options: FakeTvOptions = {}) {
    this.options = options;
  }

  /** Next reply for `api`; after the queue is empty, `setDefault` (success unless changed). */
  reply(api: CallbackApi, ...replies: Reply[]): this {
    const queue = this.replies.get(api) ?? [];
    queue.push(...replies);
    this.replies.set(api, queue);
    return this;
  }

  setDefault(api: CallbackApi, reply: Reply): this {
    this.defaults.set(api, reply);
    return this;
  }

  callsTo(api: string): { api: string; args: readonly unknown[]; at: number }[] {
    return this.calls.filter((call) => call.api === api);
  }

  pendingOf(api: CallbackApi): PendingCall[] {
    return this.pending.filter((call) => call.api === api && !call.settled);
  }

  /** Fires every registered resolution listener, as the TV would on a mode change. */
  emitResolutionChange(): void {
    const resolution = this.resolution ?? { width: 0, height: 0, frequency: 0 };
    for (const listener of [...this.resolutionListeners.values()]) listener(resolution, 'MAIN');
  }

  get tizen(): TizenGlobal {
    const omit = new Set(this.options.omit ?? []);
    return {
      ...(omit.has('tvwindow') ? {} : { tvwindow: this.tvwindow() }),
      ...(omit.has('systeminfo') ? {} : { systeminfo: this.systeminfo() }),
      ...(omit.has('application') ? {} : { application: this.application() }),
    };
  }

  get webapis(): WebApisGlobal | undefined {
    const mode = this.options.webapis ?? 'full';
    if (mode === 'none') return undefined;
    const productinfo = {
      getModel: (): string => this.model,
      getRealModel: (): string => this.realModel,
      getFirmware: (): string => this.firmware,
    };
    const appcommon = {
      AppCommonScreenSaverState:
        this.screenSaverOffConstant === undefined ? {} : { SCREEN_SAVER_OFF: this.screenSaverOffConstant },
      setScreenSaver: (state: number, onSuccess: () => void, onError: TizenErrorCallback): void => {
        this.answer('setScreenSaver', [state], onSuccess, onError, () => undefined);
      },
    };
    return {
      ...(mode === 'no-productinfo' ? {} : { productinfo }),
      ...(mode === 'no-appcommon' ? {} : { appcommon }),
    };
  }

  private tvwindow(): NonNullable<TizenGlobal['tvwindow']> {
    return {
      setSource: (source, onSuccess, onError, type) => {
        this.setSourceInFlight += 1;
        this.maxSetSourceInFlight = Math.max(this.maxSetSourceInFlight, this.setSourceInFlight);
        const done = (): void => {
          this.setSourceInFlight -= 1;
        };
        try {
          this.answer(
            'setSource',
            [source, type],
            () => {
              done();
              this.active = source;
              onSuccess(source, 'MAIN');
            },
            (error) => {
              done();
              onError(error);
            },
            () => undefined,
          );
        } catch (error) {
          done();
          throw error;
        }
      },
      getSource: () => {
        this.calls.push({ api: 'getSource', args: ['MAIN'], at: Date.now() });
        if (this.getSourceThrows !== null) throw this.getSourceThrows;
        if (this.getSourceResult !== null) return this.getSourceResult();
        if (this.active === null) return null;
        return { type: this.active.type, number: this.active.number, signal: this.signal ?? null };
      },
      show: (onSuccess, onError, rectangle, type, zPosition) => {
        this.answer(
          'show',
          [rectangle, type, zPosition],
          () => {
            this.shownRects.push(rectangle);
            onSuccess(this.effectiveRect, 'MAIN');
          },
          onError,
          () => undefined,
        );
      },
      getRect: (onSuccess, onError, unit, type) => {
        this.answer('getRect', [unit, type], () => { onSuccess(this.effectiveRect, 'MAIN'); }, onError, () => undefined);
      },
      getVideoResolution: () => {
        this.calls.push({ api: 'getVideoResolution', args: ['MAIN'], at: Date.now() });
        if (this.getVideoResolutionThrows !== null) throw this.getVideoResolutionThrows;
        return this.resolution;
      },
      addVideoResolutionChangeListener: (callback) => {
        this.calls.push({ api: 'addVideoResolutionChangeListener', args: ['MAIN'], at: Date.now() });
        if (this.addListenerThrows !== null) throw this.addListenerThrows;
        const id = this.nextListenerId++;
        this.resolutionListeners.set(id, callback);
        return id;
      },
      removeVideoResolutionChangeListener: (listenerId) => {
        this.calls.push({ api: 'removeVideoResolutionChangeListener', args: [listenerId], at: Date.now() });
        this.removedListenerIds.push(listenerId);
        if (this.removeListenerThrows !== null) throw this.removeListenerThrows;
        this.resolutionListeners.delete(listenerId);
      },
    };
  }

  private systeminfo(): NonNullable<TizenGlobal['systeminfo']> {
    return {
      getPropertyValue: (property, onSuccess, onError) => {
        this.answer(
          'getPropertyValue',
          [property],
          () => {
            // Fresh arrays each time, but the same source objects: the adapter must keep these.
            onSuccess({ connected: [...this.connected], disconnected: [...this.disconnected] });
          },
          onError,
          () => undefined,
        );
      },
      getCapability: (key) => {
        this.calls.push({ api: 'getCapability', args: [key], at: Date.now() });
        if (this.capabilityThrows !== null) throw this.capabilityThrows;
        return this.platformVersion;
      },
    };
  }

  private application(): NonNullable<TizenGlobal['application']> {
    return {
      launch: (id, onSuccess, onError) => {
        this.answer('launch', [id], () => {
          this.launched.push(id);
          onSuccess();
        }, onError, () => undefined);
      },
      getCurrentApplication: () => ({
        exit: () => {
          this.exitCalls += 1;
          if (this.exitThrows !== null) throw this.exitThrows;
        },
      }),
    };
  }

  private next(api: CallbackApi): Reply {
    const queued = this.replies.get(api)?.shift();
    return queued ?? this.defaults.get(api) ?? SUCCESS;
  }

  /** Applies the next reply. Callbacks always run asynchronously, as on the TV. */
  private answer(
    api: CallbackApi,
    args: readonly unknown[],
    onSuccess: () => void,
    onError: TizenErrorCallback,
    onSettle: () => void,
  ): void {
    const reply = this.next(api);
    this.calls.push({ api, args, at: Date.now() });
    // A real WebAPIException is not guaranteed to be an Error: tests throw plain objects too.
    if (reply.kind === 'throw') throw reply.error;
    const call: PendingCall = {
      api,
      args,
      startedAt: Date.now(),
      settled: false,
      succeed: () => {
        if (call.settled) return;
        call.settled = true;
        onSettle();
        onSuccess();
      },
      fail: (error) => {
        if (call.settled) return;
        call.settled = true;
        onSettle();
        onError(error);
      },
    };
    this.pending.push(call);
    if (reply.kind === 'success') {
      setTimeout(() => { call.succeed(); }, reply.afterMs ?? 0);
    } else if (reply.kind === 'error') {
      const error = reply.error;
      setTimeout(() => { call.fail(error); }, reply.afterMs ?? 0);
    }
  }
}

export const TV_USER_AGENT =
  'Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) AppleWebKit/537.36 (KHTML, like Gecko) 120.0.6099.5/9.0 TV Safari/537.36';

export const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.86 Safari/537.36';
