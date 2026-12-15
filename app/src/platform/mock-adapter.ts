/**
 * Browser-only simulation of the TV, for development and tests. main.ts picks it only when there
 * is no `tizen` global AND the user agent is not a TV; it refuses to run on a TV (AGENTS.md).
 *
 * Scenarios are chosen with the query string, several separated by commas:
 *   ?mock=no-signal        connected inputs report signal false
 *   ?mock=signal-null      connected inputs report signal null (unknown)
 *   ?mock=setsource-fail   setSource always fails with UnknownError
 *   ?mock=timeout          setSource never answers
 *   ?mock=no-inputs        every HDMI port is disconnected
 *   ?mock=show-first       setSource fails until show() has run once (exercises the order fallback)
 *
 * When given a `plane` element it paints a stand-in for the TV video plane behind the HTML, so
 * the OSD can be checked against "video" in a browser.
 */
import {
  PlatformError,
  type DeviceInfo,
  type InputSource,
  type SignalState,
  type SourceId,
  type VideoInfo,
} from './contracts';
import type { PlatformOptions, PrototypePlatform, WindowRect } from './extensions';
import { isTizenUserAgent, parseChromiumVersion, portOf, sourceIdFor, toVideoInfo } from './normalize';

export const MOCK_SCENARIOS = [
  'no-signal',
  'signal-null',
  'setsource-fail',
  'timeout',
  'no-inputs',
  'show-first',
] as const;

export type MockScenario = (typeof MOCK_SCENARIOS)[number];

export interface MockScenarioSelection {
  scenarios: ReadonlySet<MockScenario>;
  /** Names in `?mock=` that are not scenarios, reported so a typo is visible. */
  unknown: readonly string[];
}

export function parseMockScenarios(search: string): MockScenarioSelection {
  const scenarios = new Set<MockScenario>();
  const unknown: string[] = [];
  const value = new URLSearchParams(search).get('mock') ?? '';
  for (const name of value.split(',').map((part) => part.trim()).filter((part) => part !== '')) {
    const scenario = MOCK_SCENARIOS.find((candidate) => candidate === name);
    if (scenario === undefined) unknown.push(name);
    else scenarios.add(scenario);
  }
  return { scenarios, unknown };
}

interface MockPort {
  port: number;
  connected: boolean;
  /** Raw `frequency` as a TV would return it. */
  width: number;
  height: number;
  rawFrequency: number;
}

/** Port 1 reports Hz, port 2 hundredths of Hz, as some TVs do (ADR 0002). */
const PORTS: readonly MockPort[] = [
  { port: 1, connected: true, width: 3840, height: 2160, rawFrequency: 60 },
  { port: 2, connected: true, width: 3840, height: 2160, rawFrequency: 16500 },
  { port: 3, connected: false, width: 0, height: 0, rawFrequency: 0 },
  { port: 4, connected: false, width: 0, height: 0, rawFrequency: 0 },
];

const RECT: readonly string[] = ['0px', '0px', '1920px', '1080px'];

export interface MockOptions extends PlatformOptions {
  scenarios?: ReadonlySet<MockScenario>;
  plane?: HTMLElement | null;
  /** Simulated latency of setSource / show in ms. */
  delays?: { setSource?: number; show?: number; videoEvent?: number };
  /** Defaults to navigator.userAgent; injectable for tests. */
  userAgent?: string;
}

export function createMockPlatform(options: MockOptions = {}): PrototypePlatform {
  const userAgent = options.userAgent ?? navigator.userAgent;
  if (isTizenUserAgent(userAgent)) {
    throw new Error('The mock platform must never run on a TV');
  }
  return new MockPlatform(options, userAgent);
}

class MockPlatform implements PrototypePlatform {
  readonly kind = 'mock';
  private readonly scenarios: ReadonlySet<MockScenario>;
  private readonly plane: HTMLElement | null;
  private readonly report: (message: string) => void;
  private readonly userAgent: string;
  private readonly delays: { setSource: number; show: number; videoEvent: number };
  private readonly listeners = new Set<() => void>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private active: MockPort | null = null;
  private shown = false;
  private closed = false;

  constructor(options: MockOptions, userAgent: string) {
    this.scenarios = options.scenarios ?? new Set();
    this.plane = options.plane ?? null;
    this.report = options.report ?? (() => undefined);
    this.userAgent = userAgent;
    this.delays = {
      setSource: options.delays?.setSource ?? 300,
      show: options.delays?.show ?? 100,
      videoEvent: options.delays?.videoEvent ?? 200,
    };
    this.paint();
  }

  private ports(): readonly MockPort[] {
    if (!this.scenarios.has('no-inputs')) return PORTS;
    return PORTS.map((port) => ({ ...port, connected: false }));
  }

  listInputs(): Promise<InputSource[]> {
    return this.after(20, () =>
      this.ports().map(({ port, connected }) => ({ id: sourceIdFor(port), port, connected })),
    );
  }

  selectInput(id: SourceId): Promise<void> {
    const operation = 'tvwindow.setSource';
    if (this.scenarios.has('timeout')) return new Promise<void>(() => undefined);
    return this.after(this.delays.setSource, () => {
      if (this.scenarios.has('setsource-fail')) {
        throw new PlatformError('unknown', operation, 'Fallo simulado de setSource', 'UnknownError');
      }
      if (this.scenarios.has('show-first') && !this.shown) {
        throw new PlatformError('unknown', operation, 'Simulado: setSource exige show() antes', 'UnknownError');
      }
      const port = this.ports().find((candidate) => candidate.port === portOf(id));
      if (port === undefined) {
        throw new PlatformError('invalid-source', operation, `${id} no figura en VIDEOSOURCE`);
      }
      this.active = port;
      this.paint();
      this.schedule(this.delays.videoEvent, () => {
        for (const listener of this.listeners) listener();
      });
    });
  }

  showVideo(): Promise<void> {
    return this.after(this.delays.show, () => {
      this.shown = true;
      this.paint();
    });
  }

  getActiveInput(): Promise<SourceId | null> {
    return this.after(0, () => (this.active === null ? null : sourceIdFor(this.active.port)));
  }

  getSignal(): Promise<SignalState> {
    return this.after(0, () => this.signal());
  }

  private signal(): SignalState {
    if (this.active === null || this.scenarios.has('signal-null')) return 'unknown';
    if (!this.active.connected || this.scenarios.has('no-signal')) return 'absent';
    return 'present';
  }

  getVideoInfo(): Promise<VideoInfo | null> {
    return this.after(0, () => {
      if (this.active === null || this.signal() === 'absent') return null;
      const { width, height, rawFrequency } = this.active;
      return toVideoInfo(width, height, rawFrequency);
    });
  }

  getDeviceInfo(): Promise<DeviceInfo> {
    return this.after(0, () => ({
      tizenVersion: null,
      chromiumVersion: parseChromiumVersion(this.userAgent),
      model: null,
      firmware: null,
    }));
  }

  onVideoChange(cb: () => void): () => void {
    const listener = (): void => {
      cb();
    };
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  openNativeViewer(id?: SourceId): Promise<void> {
    return this.after(50, () => {
      this.report(`Simulado: se abriría org.tizen.tv-viewer${id === undefined ? '' : ` en ${id}`}`);
    });
  }

  exit(): void {
    this.closed = true;
    this.paint();
    this.report('Simulado: exit(). Una pestaña del navegador no puede cerrarse sola; recarga para volver');
  }

  getWindowRect(): Promise<WindowRect> {
    return this.after(0, () => {
      if (!this.shown) {
        throw new PlatformError('unknown', 'tvwindow.getRect', 'Simulado: la ventana MAIN no se ha mostrado', 'UnknownError');
      }
      return { requested: RECT, effective: RECT };
    });
  }

  disableScreenSaver(): Promise<void> {
    return this.after(0, () => undefined);
  }

  dispose(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.listeners.clear();
  }

  private after<T>(ms: number, run: () => T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.schedule(ms, () => {
        try {
          resolve(run());
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    });
  }

  private schedule(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  /** Paints the stand-in video plane. Text only, no animation. */
  private paint(): void {
    if (this.plane === null) return;
    let label: string;
    let tone: string;
    if (this.closed) {
      label = 'App cerrada (simulado). Recarga la página.';
      tone = 'closed';
    } else if (!this.shown || this.active === null) {
      label = 'Ventana de vídeo no mostrada';
      tone = 'idle';
    } else if (this.signal() === 'absent') {
      label = `HDMI ${String(this.active.port)}: sin señal`;
      tone = 'idle';
    } else {
      const { width, height, rawFrequency } = this.active;
      const info = toVideoInfo(width, height, rawFrequency);
      label = `HDMI ${String(this.active.port)} · ${String(width)}×${String(height)} · ${String(info.reportedHz)} Hz`;
      tone = `port-${String(this.active.port)}`;
    }
    this.plane.dataset['tone'] = tone;
    this.plane.textContent = `SIMULACIÓN · ${label}`;
  }
}
