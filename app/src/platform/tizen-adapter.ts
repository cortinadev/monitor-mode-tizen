/**
 * The only module that touches the `tizen` and `webapis` globals (AGENTS.md).
 *
 * Every failure, thrown synchronously, delivered to an error callback or caused by platform data
 * of an unexpected shape, leaves this file as a PlatformError. Timeouts are not applied here: core/source-controller.ts wraps every call of both
 * adapters with the same limit, so the mock exercises the same path.
 *
 * Nothing in this file has run on the QN90F yet: each behaviour is `documentado` or `hipótesis`
 * as recorded in docs/api-research.md.
 */
import {
  PlatformError,
  type DeviceInfo,
  type InputSource,
  type PlatformErrorCode,
  type SignalState,
  type SourceId,
  type VideoInfo,
} from './contracts';
import type { PlatformOptions, MonitorPlatform, WindowRect } from './contracts';
import {
  describeError,
  parseChromiumVersion,
  sourceIdFor,
  toVideoInfo,
  withTimeout,
} from './normalize';
import type {
  TizenError,
  TizenErrorCallback,
  TizenGlobal,
  TizenVideoResolution,
  TizenVideoSource,
  TizenVideoSourceSet,
  TizenWindowRect,
  WebApisGlobal,
} from './tizen-types';

const NATIVE_VIEWER_APP_ID = 'org.tizen.tv-viewer';
const PLATFORM_VERSION_KEY = 'http://tizen.org/feature/platform.version';
/**
 * Full screen in the 1920x1080 logical space of Samsung's overlay example; Padthru uses the same
 * rectangle on a 4K Q70A. It does not ask the TV to scale the HDMI signal down to 1080p.
 */
const FULL_SCREEN_PX: readonly string[] = ['0px', '0px', '1920px', '1080px'];
/** Documented alternative, tried once if the TV rejects the pixel rectangle. */
const FULL_SCREEN_PERCENT: readonly string[] = ['0%', '0%', '100%', '100%'];
/** openNativeViewer must still reach the native TV if setSource hangs. */
const NATIVE_VIEWER_SOURCE_DEADLINE_MS = 4000;

export interface TizenEnvironment {
  tizen: TizenGlobal | undefined;
  webapis: WebApisGlobal | undefined;
  userAgent: string;
}

export function readTizenEnvironment(): TizenEnvironment {
  const scope = window as unknown as { tizen?: TizenGlobal; webapis?: WebApisGlobal };
  return { tizen: scope.tizen, webapis: scope.webapis, userAgent: navigator.userAgent };
}

/**
 * Returns null when there is no `tizen` global (a desktop browser). Callers must not fall back
 * to the mock on a TV: see main.ts.
 */
export function createTizenPlatform(
  options: PlatformOptions & { env?: TizenEnvironment } = {},
): MonitorPlatform | null {
  const env = options.env ?? readTizenEnvironment();
  if (env.tizen === undefined) return null;
  return new TizenPlatform(env, options.report ?? (() => undefined));
}

/** Maps a native WebAPIException name to the contract's codes (docs/api-research.md, §4). */
export function toPlatformError(error: unknown, operation: string): PlatformError {
  if (error instanceof PlatformError) return error;
  const native = error as TizenError | null | undefined;
  const name = typeof native?.name === 'string' && native.name !== '' ? native.name : null;
  const text = typeof native?.message === 'string' ? native.message : '';
  const message = text !== '' ? text : (name ?? String(error));
  return new PlatformError(codeFor(name, operation), operation, message, name);
}

function codeFor(name: string | null, operation: string): PlatformErrorCode {
  switch (name) {
    case 'SecurityError':
      return 'permission-denied';
    case 'NotSupportedError':
    case 'NotFoundError':
      return 'not-supported';
    case 'InvalidValuesError':
      return operation === 'tvwindow.setSource' ? 'invalid-source' : 'unknown';
    default:
      return 'unknown';
  }
}

/** Runs a callback-style API; synchronous throws and error callbacks both reject. */
function invoke<T>(
  operation: string,
  run: (resolve: (value: T) => void, reject: TizenErrorCallback) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const fail = (error: unknown): void => {
      reject(toPlatformError(error, operation));
    };
    try {
      run(resolve, fail);
    } catch (error) {
      fail(error);
    }
  });
}

/**
 * Runs adapter code as a promise. Any throw or rejection leaves as a PlatformError for
 * `operation`, including a TypeError raised by platform data that does not match the
 * documented shape (the contract promises PlatformError only).
 */
function guarded<T>(operation: string, run: () => T | Promise<T>): Promise<T> {
  return new Promise<T>((resolve) => {
    resolve(run());
  }).catch((error: unknown) => {
    throw toPlatformError(error, operation);
  });
}

function sync<T>(operation: string, run: () => T): T {
  try {
    return run();
  } catch (error) {
    throw toPlatformError(error, operation);
  }
}

/** A source object with the documented fields; anything else is ignored, never trusted. */
function isVideoSource(value: unknown): value is TizenVideoSource {
  if (typeof value !== 'object' || value === null) return false;
  const source = value as { type?: unknown; number?: unknown };
  return typeof source.type === 'string' && typeof source.number === 'number';
}

function isHdmi(source: TizenVideoSource): boolean {
  return source.type.toUpperCase() === 'HDMI';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Short printable form of unexpected platform data, for the diagnostics log. */
function preview(value: unknown): string {
  // JSON.stringify returns undefined for these, despite its declared type.
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') return String(value);
  let text: string;
  try {
    text = JSON.stringify(value);
  } catch {
    text = Object.prototype.toString.call(value);
  }
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

class TizenPlatform implements MonitorPlatform {
  readonly kind = 'tizen';
  private readonly tizen: TizenGlobal;
  private readonly webapis: WebApisGlobal | undefined;
  private readonly userAgent: string;
  private readonly report: (message: string) => void;
  /** Original VIDEOSOURCE objects: setSource must receive these, not hand-made copies. */
  private readonly sources = new Map<SourceId, TizenVideoSource>();
  private readonly listenerIds = new Set<number>();
  private requestedRect: readonly string[] | null = null;

  constructor(env: TizenEnvironment, report: (message: string) => void) {
    if (env.tizen === undefined) throw new Error('TizenPlatform needs the tizen global');
    this.tizen = env.tizen;
    this.webapis = env.webapis;
    this.userAgent = env.userAgent;
    this.report = report;
  }

  listInputs(): Promise<InputSource[]> {
    const operation = 'systeminfo.getPropertyValue(VIDEOSOURCE)';
    return guarded(operation, async () => {
      const systeminfo = this.api('systeminfo', operation);
      const set = await invoke<TizenVideoSourceSet | null | undefined>(operation, (resolve, reject) => {
        systeminfo.getPropertyValue('VIDEOSOURCE', resolve, reject);
      });

      const inputs = new Map<SourceId, InputSource>();
      this.sources.clear();
      const add = (list: unknown, connected: boolean): void => {
        if (list === undefined || list === null) return;
        if (!Array.isArray(list)) {
          this.report(`VIDEOSOURCE: se ignora una lista que no es un array: ${preview(list)}`);
          return;
        }
        for (const source of list as unknown[]) {
          // One malformed entry must not hide the valid ones.
          if (!isVideoSource(source)) {
            this.report(`VIDEOSOURCE: se ignora una fuente mal formada: ${preview(source)}`);
            continue;
          }
          const port = source.number;
          if (!isHdmi(source) || !Number.isInteger(port) || port < 1) continue;
          const id = sourceIdFor(port);
          // A port listed as connected wins over a stale "disconnected" entry.
          if (inputs.has(id)) continue;
          inputs.set(id, { id, port, connected });
          this.sources.set(id, source);
        }
      };
      add(set?.connected, true);
      add(set?.disconnected, false);
      return [...inputs.values()].sort((a, b) => a.port - b.port);
    });
  }

  selectInput(id: SourceId): Promise<void> {
    const operation = 'tvwindow.setSource';
    return guarded(operation, async () => {
      const tvwindow = this.api('tvwindow', operation);
      if (!this.sources.has(id)) await this.listInputs();
      const source = this.sources.get(id);
      if (source === undefined) {
        throw new PlatformError('invalid-source', operation, `${id} no figura en VIDEOSOURCE`);
      }
      await invoke<undefined>(operation, (resolve, reject) => {
        tvwindow.setSource(source, () => { resolve(undefined); }, reject, 'MAIN');
      });
    });
  }

  showVideo(): Promise<void> {
    return guarded('tvwindow.show', async () => {
      try {
        await this.show(FULL_SCREEN_PX);
      } catch (error) {
        const name = error instanceof PlatformError ? error.nativeName : null;
        if (name !== 'InvalidValuesError' && name !== 'NotSupportedError') throw error;
        this.report(
          `show() rechazó ${FULL_SCREEN_PX.join(' ')} (${name}); se reintenta con ${FULL_SCREEN_PERCENT.join(' ')}`,
        );
        await this.show(FULL_SCREEN_PERCENT);
      }
    });
  }

  private async show(rectangle: readonly string[]): Promise<void> {
    const operation = 'tvwindow.show';
    const tvwindow = this.api('tvwindow', operation);
    await invoke<undefined>(operation, (resolve, reject) => {
      tvwindow.show(() => { resolve(undefined); }, reject, rectangle, 'MAIN', 'BEHIND');
    });
    this.requestedRect = rectangle;
  }

  getActiveInput(): Promise<SourceId | null> {
    return guarded('tvwindow.getSource', () => {
      const source = this.readSource();
      if (source === null || !isHdmi(source)) return null;
      return Number.isInteger(source.number) && source.number > 0 ? sourceIdFor(source.number) : null;
    });
  }

  getSignal(): Promise<SignalState> {
    return guarded('tvwindow.getSource', () => {
      const signal = this.readSource()?.signal;
      // null or undefined means the TV could not tell: never report it as absent.
      if (signal === true) return 'present';
      if (signal === false) return 'absent';
      return 'unknown';
    });
  }

  /** getSource('MAIN'); null when the TV returns nothing usable (undefined included). */
  private readSource(): TizenVideoSource | null {
    const operation = 'tvwindow.getSource';
    const tvwindow = this.api('tvwindow', operation);
    const source: unknown = sync(operation, () => tvwindow.getSource('MAIN'));
    if (source === null || source === undefined) return null;
    if (!isVideoSource(source)) {
      this.report(`getSource(MAIN) devolvió un valor mal formado: ${preview(source)}`);
      return null;
    }
    return source;
  }

  getVideoInfo(): Promise<VideoInfo | null> {
    const operation = 'tvwindow.getVideoResolution';
    return guarded(operation, () => {
      const tvwindow = this.api('tvwindow', operation);
      const resolution: unknown = sync(operation, () => tvwindow.getVideoResolution('MAIN'));
      if (typeof resolution !== 'object' || resolution === null) return null;
      const { width, height, frequency } = resolution as Partial<Record<keyof TizenVideoResolution, unknown>>;
      // Reported verbatim, zeros included: what the TV returns without signal is a P0 question.
      if (!isFiniteNumber(width) || !isFiniteNumber(height) || !isFiniteNumber(frequency)) return null;
      return toVideoInfo(width, height, frequency);
    });
  }

  getDeviceInfo(): Promise<DeviceInfo> {
    return guarded('getDeviceInfo', () => this.readDeviceInfo());
  }

  private readDeviceInfo(): DeviceInfo {
    const tizenVersion = this.optional('systeminfo.getCapability(platform.version)', () => {
      // Documented as a "[Major].[Minor].[Patch]" string; anything else is not trusted.
      const value = this.tizen.systeminfo?.getCapability(PLATFORM_VERSION_KEY);
      return typeof value === 'string' && value !== '' ? value : null;
    });
    const productinfo = this.productInfo();
    const realModel = this.optional('productinfo.getRealModel', () => productinfo?.getRealModel?.() ?? null);
    const model = this.optional('productinfo.getModel', () => productinfo?.getModel?.() ?? null);
    const firmware = this.optional('productinfo.getFirmware', () => productinfo?.getFirmware?.() ?? null);
    return {
      tizenVersion,
      chromiumVersion: parseChromiumVersion(this.userAgent),
      model: realModel !== null && model !== null && realModel !== model ? `${realModel} (${model})` : (realModel ?? model),
      firmware,
    };
  }

  private productInfo(): WebApisGlobal['productinfo'] {
    if (this.webapis === undefined) {
      this.report('webapis no está definido: $WEBAPIS/webapis/webapis.js no se cargó (sin modelo ni firmware)');
      return undefined;
    }
    if (this.webapis.productinfo === undefined) this.report('webapis.productinfo no está disponible');
    return this.webapis.productinfo;
  }

  /** Optional diagnostics: a failure is reported and becomes null instead of an error. */
  private optional(operation: string, read: () => string | null): string | null {
    try {
      const value = read();
      return value === '' ? null : value;
    } catch (error) {
      this.report(`No se pudo leer ${operation}: ${describeError(toPlatformError(error, operation))}`);
      return null;
    }
  }

  /** Throws PlatformError synchronously when the resolution listener cannot be added. */
  onVideoChange(cb: () => void): () => void {
    const operation = 'tvwindow.addVideoResolutionChangeListener';
    const tvwindow = this.api('tvwindow', operation);
    const listenerId = sync(operation, () =>
      tvwindow.addVideoResolutionChangeListener(() => { cb(); }, 'MAIN'),
    );
    this.listenerIds.add(listenerId);
    return () => {
      if (!this.listenerIds.delete(listenerId)) return;
      this.removeListener(listenerId);
    };
  }

  private removeListener(listenerId: number): void {
    try {
      this.tizen.tvwindow?.removeVideoResolutionChangeListener(listenerId);
    } catch (error) {
      const operation = 'tvwindow.removeVideoResolutionChangeListener';
      this.report(describeError(toPlatformError(error, operation)));
    }
  }

  openNativeViewer(id?: SourceId): Promise<void> {
    const operation = `application.launch(${NATIVE_VIEWER_APP_ID})`;
    return guarded(operation, async () => {
      const application = this.api('application', operation);
      if (id !== undefined) {
        // Community apps select the HDMI first so the viewer opens on it (ADR 0002, arn0-tv).
        // Leaving to the native TV matters more than the input, so a failure here only reports.
        try {
          await withTimeout(this.selectInput(id), NATIVE_VIEWER_SOURCE_DEADLINE_MS, 'tvwindow.setSource');
        } catch (error) {
          this.report(`setSource(${id}) antes de abrir la TV nativa falló: ${describeError(error)}. Se abre igualmente.`);
        }
      }
      await invoke<undefined>(operation, (resolve, reject) => {
        application.launch(NATIVE_VIEWER_APP_ID, () => { resolve(undefined); }, reject);
      });
    });
  }

  /** Throws PlatformError synchronously when the app cannot be closed. */
  exit(): void {
    const operation = 'application.getCurrentApplication().exit';
    const application = this.api('application', operation);
    sync(operation, () => { application.getCurrentApplication().exit(); });
  }

  getWindowRect(): Promise<WindowRect> {
    const operation = 'tvwindow.getRect';
    return guarded(operation, async () => {
      const tvwindow = this.api('tvwindow', operation);
      const rect = await invoke<TizenWindowRect>(operation, (resolve, reject) => {
        tvwindow.getRect(resolve, reject, 'px', 'MAIN');
      });
      return { requested: this.requestedRect, effective: [...rect].map(String) };
    });
  }

  disableScreenSaver(): Promise<void> {
    const operation = 'appcommon.setScreenSaver(SCREEN_SAVER_OFF)';
    return guarded(operation, async () => {
      if (this.webapis === undefined) {
        throw new PlatformError('not-supported', operation, 'webapis no está definido: $WEBAPIS/webapis/webapis.js no se cargó');
      }
      const appcommon = this.webapis.appcommon;
      if (appcommon?.setScreenSaver === undefined) {
        throw new PlatformError('not-supported', operation, 'webapis.appcommon.setScreenSaver no está disponible');
      }
      const screenSaver = appcommon as Required<Pick<typeof appcommon, 'setScreenSaver'>>;
      // SCREEN_SAVER_OFF is documented as 0; the constant is preferred when present.
      const off = appcommon.AppCommonScreenSaverState?.SCREEN_SAVER_OFF ?? 0;
      await invoke<undefined>(operation, (resolve, reject) => {
        screenSaver.setScreenSaver(off, () => { resolve(undefined); }, reject);
      });
    });
  }

  dispose(): void {
    for (const listenerId of this.listenerIds) this.removeListener(listenerId);
    this.listenerIds.clear();
  }

  private api<K extends keyof TizenGlobal>(name: K, operation: string): NonNullable<TizenGlobal[K]> {
    const value = this.tizen[name];
    if (value === undefined) {
      throw new PlatformError('not-supported', operation, `tizen.${name} no está disponible`);
    }
    return value;
  }
}
