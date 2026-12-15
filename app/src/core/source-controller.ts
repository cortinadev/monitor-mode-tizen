/**
 * Input selection, signal monitoring and lifecycle, independent of the DOM.
 *
 * - Every platform call goes through `call()`: synchronous throws, the timeout and error
 *   normalisation are handled in one place for both adapters.
 * - Input changes are serialised. Each request gets an operation id; when several arrive, the
 *   latest wins and results of older ones are dropped (`Superseded`).
 * - A change is setSource then show (ADR 0002). If that fails, the reverse order is tried once
 *   and the order that worked is remembered for the session.
 * - Signal is polled only while the app is visible, starting after a grace period, plus the
 *   resolution listener. `unknown` is never treated as `absent`, and losing the signal never
 *   changes the input.
 *
 * Timers are the global ones, so tests can drive everything with fake timers.
 */
import type { EventLog } from '../diagnostics/logger';
import {
  PlatformError,
  type DeviceInfo,
  type InputSource,
  type SignalState,
  type SourceId,
  type VideoInfo,
} from '../platform/contracts';
import type { PrototypePlatform, WindowRect } from '../platform/extensions';
import { describeError, inputLabel, withTimeout } from '../platform/normalize';
import { Poller } from './poller';
import type { Settings } from './settings';

export type CallOrder = 'source-then-show' | 'show-then-source';
/** `idle`: nothing selected (no input connected). `error`: the last discovery or change failed. */
export type Phase = 'starting' | 'switching' | 'active' | 'idle' | 'error';
export type SwitchReason = 'startup' | 'user' | 'resume';
export type ScreenSaverState = 'pending' | 'disabled' | 'failed';

export interface ControllerState {
  readonly phase: Phase;
  readonly inputs: readonly InputSource[];
  /** Input the app last showed successfully. */
  readonly current: SourceId | null;
  /** Input of the change in progress, or of the change that failed. */
  readonly target: SourceId | null;
  readonly switchReason: SwitchReason | null;
  /** Active source according to `getSource('MAIN')` at the last poll. */
  readonly platformInput: SourceId | null;
  readonly signal: SignalState;
  /** True from a successful change until the first signal read (grace period). */
  readonly signalSettling: boolean;
  readonly signalCheckedAt: number | null;
  readonly video: VideoInfo | null;
  readonly rect: WindowRect | null;
  /** Order that worked in the last successful change. */
  readonly callOrder: CallOrder | null;
  /** Failure that put the controller in `error`; cleared by the next successful change. */
  readonly error: PlatformError | null;
  readonly device: DeviceInfo | null;
  readonly screenSaver: ScreenSaverState;
  readonly screenSaverError: string | null;
  readonly suspended: boolean;
}

export type ControllerNotice =
  | { kind: 'switch-started'; target: SourceId; reason: SwitchReason }
  | { kind: 'switched'; input: SourceId; order: CallOrder }
  | { kind: 'switch-failed'; target: SourceId; error: PlatformError }
  | { kind: 'no-input' }
  | { kind: 'signal'; signal: SignalState; previous: SignalState }
  /** A failure outside input changes: discovery, native viewer, exit. */
  | { kind: 'error'; error: PlatformError };

export interface ControllerTiming {
  /** Limit for every platform call (arn0-tv uses 8 s, ADR 0002). */
  callTimeoutMs: number;
  /** Wait after a change before reading the signal (Padthru uses 1.5 s, ADR 0002). */
  signalGraceMs: number;
  pollIntervalMs: number;
}

export const DEFAULT_TIMING: ControllerTiming = {
  callTimeoutMs: 8000,
  signalGraceMs: 1500,
  pollIntervalMs: 3000,
};

export const INITIAL_STATE: ControllerState = {
  phase: 'starting',
  inputs: [],
  current: null,
  target: null,
  switchReason: null,
  platformInput: null,
  signal: 'unknown',
  signalSettling: false,
  signalCheckedAt: null,
  video: null,
  rect: null,
  callOrder: null,
  error: null,
  device: null,
  screenSaver: 'pending',
  screenSaverError: null,
  suspended: false,
};

/** Last input if it is still connected, else the first connected one, else null. */
export function chooseStartupInput(
  inputs: readonly InputSource[],
  lastInput: SourceId | null,
): SourceId | null {
  const connected = inputs.filter((input) => input.connected).sort((a, b) => a.port - b.port);
  const last = connected.find((input) => input.id === lastInput);
  return (last ?? connected[0])?.id ?? null;
}

export function orderLabel(order: CallOrder): string {
  return order === 'source-then-show' ? 'setSource → show' : 'show → setSource';
}

export function signalLabel(signal: SignalState): string {
  switch (signal) {
    case 'present':
      return 'presente';
    case 'absent':
      return 'ausente';
    case 'unknown':
      return 'desconocida';
  }
}

/** Any thrown value as PlatformError, keeping the platform's own when there is one. */
export function toPlatformError(error: unknown, operation: string): PlatformError {
  if (error instanceof PlatformError) return error;
  const name = error instanceof Error ? error.name : null;
  const message = error instanceof Error ? error.message : String(error);
  return new PlatformError('unknown', operation, message, name);
}

/** Thrown inside a change that a newer request has replaced. Never leaves this module. */
class Superseded extends Error {}

const REASON_LABELS: Record<SwitchReason, string> = {
  startup: 'arranque',
  user: 'mando',
  resume: 'vuelta a primer plano',
};

export class SourceController {
  private readonly platform: PrototypePlatform;
  private readonly settings: Settings;
  private readonly log: EventLog;
  private readonly timing: ControllerTiming;
  private readonly poller: Poller;
  private readonly stateListeners = new Set<(state: ControllerState) => void>();
  private readonly noticeListeners = new Set<(notice: ControllerNotice) => void>();
  /** Last error message per polled operation, to log changes instead of every failure. */
  private readonly pollErrors = new Map<string, string>();
  private state: ControllerState = INITIAL_STATE;
  private opSeq = 0;
  private chain: Promise<void> = Promise.resolve();
  private preferredOrder: CallOrder = 'source-then-show';
  private unsubscribeVideo: (() => void) | null = null;
  private videoEventPending = false;
  private started = false;
  private disposed = false;

  constructor(
    platform: PrototypePlatform,
    settings: Settings,
    log: EventLog,
    timing: ControllerTiming = DEFAULT_TIMING,
  ) {
    this.platform = platform;
    this.settings = settings;
    this.log = log;
    this.timing = timing;
    this.poller = new Poller((isCurrent) => this.poll(isCurrent), timing.pollIntervalMs);
  }

  getState(): ControllerState {
    return this.state;
  }

  subscribe(listener: (state: ControllerState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onNotice(listener: (notice: ControllerNotice) => void): () => void {
    this.noticeListeners.add(listener);
    return () => {
      this.noticeListeners.delete(listener);
    };
  }

  /** Boot: diagnostics in the background, then discovery and the first change. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.log.info(`Plataforma: ${this.platform.kind}`);
    void this.loadDeviceInfo();
    void this.applyScreenSaver();
    this.subscribeVideo();
    await this.discover();
  }

  /** User request from the selector. Resolves when the change (or its replacement) ends. */
  selectInput(id: SourceId): Promise<void> {
    return this.requestSwitch(id, 'user');
  }

  /** Re-reads the input list, e.g. when the selector opens. Never rejects. */
  async refreshInputs(): Promise<void> {
    try {
      this.setInputs(await this.call('listInputs', () => this.platform.listInputs()));
      this.pollErrors.delete('listInputs');
    } catch (error) {
      this.logPollError('listInputs', error);
    }
  }

  /** The app was hidden: stop timers and subscriptions; nothing runs in the background. */
  suspend(): void {
    if (this.state.suspended || this.disposed) return;
    this.poller.stop();
    this.unsubscribeVideo?.();
    this.unsubscribeVideo = null;
    this.update({ suspended: true });
    this.log.info('App oculta: sondeo y suscripciones detenidos');
  }

  /** The app is visible again: reconcile the source, signal and subscriptions. */
  resume(): void {
    if (!this.state.suspended || this.disposed) return;
    this.update({ suspended: false });
    this.log.info('App visible de nuevo: se reconcilia la fuente');
    this.subscribeVideo();
    void this.applyScreenSaver();
    const target = this.state.current ?? this.state.target;
    if (target !== null) void this.requestSwitch(target, 'resume');
    else void this.discover();
  }

  /** Hands the screen to the native TV viewer on the current input. */
  async openNativeViewer(): Promise<void> {
    const id = this.state.current ?? undefined;
    this.log.info(`Abriendo la TV nativa${id === undefined ? '' : ` en ${inputLabel(id)}`}`);
    try {
      await this.call('openNativeViewer', () => this.platform.openNativeViewer(id));
    } catch (error) {
      this.fail('openNativeViewer', error, 'No se pudo abrir la TV nativa');
    }
  }

  exit(): void {
    this.log.info('Salir: se cierra la app');
    try {
      this.platform.exit();
    } catch (error) {
      this.fail('exit', error, 'No se pudo cerrar la app');
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.opSeq += 1;
    this.poller.stop();
    this.unsubscribeVideo?.();
    this.unsubscribeVideo = null;
    this.platform.dispose();
    this.stateListeners.clear();
    this.noticeListeners.clear();
  }

  // --- discovery and changes ------------------------------------------------------------------

  private async discover(): Promise<void> {
    const opAtStart = this.opSeq;
    this.update({ phase: 'starting' });
    let inputs: InputSource[];
    try {
      inputs = await this.call('listInputs', () => this.platform.listInputs());
    } catch (error) {
      if (this.opSeq !== opAtStart || this.disposed) return;
      const failure = toPlatformError(error, 'listInputs');
      this.update({ phase: 'error', error: failure, target: null });
      this.fail('listInputs', failure, 'No se pudieron enumerar las entradas');
      this.startPolling(this.timing.pollIntervalMs);
      return;
    }
    // The user chose an input while discovery was running: that choice wins.
    if (this.opSeq !== opAtStart || this.disposed) return;
    this.setInputs(inputs);

    const last = this.settings.loadLastInput();
    if (last !== null) {
      const known = inputs.find((input) => input.id === last);
      const status = known === undefined ? 'ya no existe' : known.connected ? 'conectada' : 'desconectada';
      this.log.info(`Última entrada guardada: ${inputLabel(last)} (${status})`);
    }
    const pick = chooseStartupInput(inputs, last);
    if (pick === null) {
      this.update({ phase: 'idle', target: null });
      this.log.warn('No hay ninguna entrada HDMI conectada');
      this.emit({ kind: 'no-input' });
      this.startPolling(this.timing.pollIntervalMs);
      return;
    }
    await this.requestSwitch(pick, 'startup');
  }

  private requestSwitch(id: SourceId, reason: SwitchReason): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.opSeq += 1;
    const op = this.opSeq;
    this.poller.stop();
    this.update({ phase: 'switching', target: id, switchReason: reason });
    this.log.info(`Cambio #${String(op)} a ${inputLabel(id)} (${REASON_LABELS[reason]})`);
    this.emit({ kind: 'switch-started', target: id, reason });
    // Physical changes never overlap: each waits for the previous one to settle. The chain
    // never rejects, so one unexpected failure cannot block every later change.
    this.chain = this.chain
      .then(() => this.runSwitch(op, id, reason))
      .catch((error: unknown) => {
        this.log.error(`Error interno en el cambio #${String(op)}: ${describeError(error)}`);
      });
    return this.chain;
  }

  private async runSwitch(op: number, id: SourceId, reason: SwitchReason): Promise<void> {
    if (op !== this.opSeq) {
      this.log.info(`Cambio #${String(op)} descartado: hay uno más reciente`);
      return;
    }
    try {
      if (reason === 'resume') await this.logPlatformInput(op);
      const inputs = await this.step(op, 'listInputs', () => this.platform.listInputs());
      this.setInputs(inputs);
      const input = inputs.find((candidate) => candidate.id === id);
      if (input === undefined) {
        throw new PlatformError('invalid-source', 'selectInput', `${inputLabel(id)} no figura entre las entradas de la TV`);
      }
      if (!input.connected) this.log.warn(`${inputLabel(id)} figura como desconectada; se intenta igualmente`);

      const order = await this.applyInput(op, id);
      this.settings.saveLastInput(id);
      this.update({
        phase: 'active',
        current: id,
        target: null,
        switchReason: null,
        error: null,
        callOrder: order,
        signal: 'unknown',
        signalSettling: true,
        signalCheckedAt: null,
        platformInput: null,
        video: null,
        rect: null,
      });
      this.log.info(`${inputLabel(id)} mostrada con ${orderLabel(order)}`);
      this.emit({ kind: 'switched', input: id, order });
      this.startPolling(this.timing.signalGraceMs);
      void this.readWindowRect(op);
    } catch (error) {
      if (error instanceof Superseded) {
        this.log.info(`Cambio #${String(op)} interrumpido por uno más reciente`);
        return;
      }
      const failure = toPlatformError(error, 'selectInput');
      this.update({ phase: 'error', target: id, error: failure });
      this.log.error(`No se pudo mostrar ${inputLabel(id)}: ${describeError(failure)}`);
      this.emit({ kind: 'switch-failed', target: id, error: failure });
      // Keep watching whatever the TV shows now; the diagnostics panel reports it.
      this.startPolling(this.timing.signalGraceMs);
    }
  }

  /** setSource with the original source object and show(MAIN, BEHIND), in the order that works. */
  private async applyInput(op: number, id: SourceId): Promise<CallOrder> {
    const orders: CallOrder[] =
      this.preferredOrder === 'source-then-show'
        ? ['source-then-show', 'show-then-source']
        : ['show-then-source', 'source-then-show'];
    let failures = 0;
    let lastError: PlatformError | null = null;
    for (const order of orders) {
      try {
        const steps: [string, () => Promise<void>][] = [
          ['selectInput', () => this.platform.selectInput(id)],
          ['showVideo', () => this.platform.showVideo()],
        ];
        if (order === 'show-then-source') steps.reverse();
        for (const [operation, run] of steps) await this.step(op, operation, run);
        if (failures > 0) {
          this.log.warn(`Funcionó ${orderLabel(order)} tras fallar ${orderLabel(orders[0] ?? order)}`);
        }
        this.preferredOrder = order;
        return order;
      } catch (error) {
        if (error instanceof Superseded) throw error;
        lastError = toPlatformError(error, 'selectInput');
        failures += 1;
        // Each order's own error stays in the event log; the thrown error carries the last one.
        this.log.warn(`Falló el orden ${orderLabel(order)}: ${describeError(lastError)}`);
      }
    }
    const last = lastError ?? new PlatformError('unknown', 'selectInput', 'Fallo sin detalle');
    throw new PlatformError(
      last.code,
      last.operation,
      `${last.message} (fallaron los dos órdenes; detalle en el diagnóstico)`,
      last.nativeName,
    );
  }

  /** A platform call inside change `op`; throws Superseded once a newer change exists. */
  private async step<T>(op: number, operation: string, run: () => Promise<T>): Promise<T> {
    if (op !== this.opSeq) throw new Superseded();
    let result: T;
    try {
      result = await this.call(operation, run);
    } catch (error) {
      if (op !== this.opSeq) throw new Superseded();
      throw error;
    }
    if (op !== this.opSeq) throw new Superseded();
    return result;
  }

  /** Every platform call: synchronous throws, timeout and normalisation. */
  private call<T>(operation: string, run: () => Promise<T>): Promise<T> {
    let promise: Promise<T>;
    try {
      promise = run();
    } catch (error) {
      return Promise.reject(toPlatformError(error, operation));
    }
    return withTimeout(promise, this.timing.callTimeoutMs, operation).catch((error: unknown) => {
      throw toPlatformError(error, operation);
    });
  }

  private async logPlatformInput(op: number): Promise<void> {
    try {
      const active = await this.step(op, 'getActiveInput', () => this.platform.getActiveInput());
      this.log.info(`Al volver, la TV informa como fuente: ${active === null ? 'ninguna HDMI' : inputLabel(active)}`);
    } catch (error) {
      if (error instanceof Superseded) throw error;
      this.log.warn(`Al volver, no se pudo leer la fuente activa: ${describeError(error)}`);
    }
  }

  private async readWindowRect(op: number): Promise<void> {
    try {
      const rect = await this.call('getWindowRect', () => this.platform.getWindowRect());
      if (op !== this.opSeq) return;
      this.update({ rect });
      const requested = rect.requested === null ? '—' : rect.requested.join(' ');
      this.log.info(`Rectángulo pedido ${requested}; efectivo (getRect) ${rect.effective.join(' ')}`);
    } catch (error) {
      if (op !== this.opSeq) return;
      this.log.warn(`No se pudo leer el rectángulo (getRect): ${describeError(error)}`);
    }
  }

  // --- signal and video ----------------------------------------------------------------------

  private startPolling(firstDelayMs: number): void {
    if (this.state.suspended || this.disposed) return;
    this.poller.start(firstDelayMs);
  }

  private async poll(isCurrent: () => boolean): Promise<void> {
    const { phase, current, suspended } = this.state;
    if (suspended || phase === 'switching' || phase === 'starting') return;
    if (current === null) {
      // Nothing shown yet: keep the list fresh so the selector reflects a newly connected cable.
      await this.refreshInputs();
      return;
    }
    const fromListener = this.videoEventPending;
    this.videoEventPending = false;
    const [signal, platformInput, video] = await Promise.allSettled([
      this.call('getSignal', () => this.platform.getSignal()),
      this.call('getActiveInput', () => this.platform.getActiveInput()),
      this.call('getVideoInfo', () => this.platform.getVideoInfo()),
    ]);
    if (!isCurrent() || this.disposed) return;

    const previous = this.state;
    const nextSignal = this.pollResult('getSignal', signal, 'unknown');
    const nextInput = this.pollResult('getActiveInput', platformInput, previous.platformInput);
    const nextVideo = this.pollResult('getVideoInfo', video, null);
    this.update({
      signal: nextSignal,
      signalSettling: false,
      signalCheckedAt: Date.now(),
      platformInput: nextInput,
      video: nextVideo,
    });

    const name = inputLabel(current);
    if (previous.signalSettling) {
      this.log.info(`Señal de ${name} tras el cambio: ${signalLabel(nextSignal)}`);
    } else if (nextSignal !== previous.signal) {
      this.log.info(`Señal de ${name}: ${signalLabel(previous.signal)} → ${signalLabel(nextSignal)}`);
    }
    const changed = !previous.signalSettling && nextSignal !== previous.signal;
    if (changed || (previous.signalSettling && nextSignal === 'absent')) {
      this.emit({ kind: 'signal', signal: nextSignal, previous: previous.signal });
    }

    // Warn once per change of what the TV reports (the first read after a change always counts).
    const reportedChanged = previous.signalSettling || nextInput !== previous.platformInput;
    if (platformInput.status === 'fulfilled' && nextInput !== current && reportedChanged) {
      const reported = nextInput === null ? 'ninguna HDMI' : inputLabel(nextInput);
      this.log.warn(`La TV informa como fuente activa ${reported}; la app eligió ${name}`);
    }
    if (video.status === 'fulfilled' && !sameVideo(nextVideo, previous.video)) {
      const origin = fromListener ? 'evento de resolución' : 'sondeo';
      this.log.info(`Vídeo: ${describeVideo(nextVideo)} (${origin})`);
    }
  }

  /** Value of a polled call; failures are logged once per distinct message. */
  private pollResult<T>(operation: string, result: PromiseSettledResult<T>, fallback: T): T {
    if (result.status === 'fulfilled') {
      if (this.pollErrors.delete(operation)) this.log.info(`${operation} vuelve a responder`);
      return result.value;
    }
    this.logPollError(operation, result.reason);
    return fallback;
  }

  private logPollError(operation: string, error: unknown): void {
    const message = describeError(toPlatformError(error, operation));
    if (this.pollErrors.get(operation) === message) return;
    this.pollErrors.set(operation, message);
    this.log.error(message);
  }

  private onVideoEvent(): void {
    this.videoEventPending = true;
    // During the grace period the first poll will read it anyway.
    if (!this.state.signalSettling) this.poller.runNow();
  }

  private subscribeVideo(): void {
    if (this.unsubscribeVideo !== null) return;
    try {
      this.unsubscribeVideo = this.platform.onVideoChange(() => {
        this.onVideoEvent();
      });
    } catch (error) {
      this.log.error(`No se pudo escuchar los cambios de resolución: ${describeError(toPlatformError(error, 'onVideoChange'))}`);
    }
  }

  // --- diagnostics ---------------------------------------------------------------------------

  private async loadDeviceInfo(): Promise<void> {
    try {
      const device = await this.call('getDeviceInfo', () => this.platform.getDeviceInfo());
      if (this.disposed) return;
      this.update({ device });
      const show = (value: string | null): string => value ?? 'no disponible';
      this.log.info(
        `Tizen ${show(device.tizenVersion)} · Chromium ${show(device.chromiumVersion)} · modelo ${show(device.model)} · firmware ${show(device.firmware)}`,
      );
    } catch (error) {
      this.log.error(`No se pudo leer la información del dispositivo: ${describeError(error)}`);
    }
  }

  private async applyScreenSaver(): Promise<void> {
    this.update({ screenSaver: 'pending', screenSaverError: null });
    try {
      await this.call('disableScreenSaver', () => this.platform.disableScreenSaver());
      if (this.disposed) return;
      this.update({ screenSaver: 'disabled' });
      this.log.info('Salvapantallas: la TV aceptó desactivarlo');
    } catch (error) {
      if (this.disposed) return;
      const message = describeError(toPlatformError(error, 'disableScreenSaver'));
      this.update({ screenSaver: 'failed', screenSaverError: message });
      this.log.warn(`No se pudo desactivar el salvapantallas: ${message}`);
    }
  }

  // --- state ---------------------------------------------------------------------------------

  private setInputs(inputs: readonly InputSource[]): void {
    const before = this.state.inputs;
    if (before.length === 0) {
      const list = inputs.map((input) => `${inputLabel(input.id)}${input.connected ? ' (conectada)' : ''}`);
      this.log.info(`Entradas HDMI: ${list.length > 0 ? list.join(', ') : 'ninguna'}`);
    } else {
      for (const input of inputs) {
        const old = before.find((candidate) => candidate.id === input.id);
        if (old === undefined) this.log.info(`Nueva entrada: ${inputLabel(input.id)}`);
        else if (old.connected !== input.connected) {
          this.log.info(`${inputLabel(input.id)}: ${input.connected ? 'conectada' : 'desconectada'}`);
        }
      }
      for (const old of before) {
        if (!inputs.some((input) => input.id === old.id)) this.log.info(`Ya no figura: ${inputLabel(old.id)}`);
      }
    }
    this.update({ inputs: [...inputs] });
  }

  private fail(operation: string, error: unknown, context: string): void {
    const failure = toPlatformError(error, operation);
    this.log.error(`${context}: ${describeError(failure)}`);
    this.emit({ kind: 'error', error: failure });
  }

  private update(patch: Partial<ControllerState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    for (const listener of this.stateListeners) this.notify(() => { listener(this.state); });
  }

  private emit(notice: ControllerNotice): void {
    if (this.disposed) return;
    for (const listener of this.noticeListeners) this.notify(() => { listener(notice); });
  }

  /** A failing listener (e.g. a rendering bug) must not break the controller. */
  private notify(run: () => void): void {
    try {
      run();
    } catch (error) {
      this.log.error(`Error interno en la interfaz: ${describeError(error)}`);
    }
  }
}

function sameVideo(a: VideoInfo | null, b: VideoInfo | null): boolean {
  if (a === null || b === null) return a === b;
  return a.width === b.width && a.height === b.height && a.rawFrequency === b.rawFrequency;
}

/** e.g. `3840×2160 · 165 Hz (bruto 16500)`. */
export function describeVideo(video: VideoInfo | null): string {
  if (video === null) return 'sin datos';
  return `${String(video.width)}×${String(video.height)} · ${formatHz(video.reportedHz)} Hz (bruto ${String(video.rawFrequency)})`;
}

/** Up to two decimals with a decimal comma: 59.94 -> `59,94`, 165 -> `165`. */
export function formatHz(hz: number): string {
  return String(Math.round(hz * 100) / 100).replace('.', ',');
}
