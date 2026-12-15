/**
 * Input selection, signal monitoring and lifecycle, independent of the DOM.
 *
 * - Every platform call goes through `call()`: synchronous throws, the timeout and error
 *   normalisation are handled in one place for both adapters.
 * - Everything that touches the screen (input changes, the native viewer, follow-ups of late
 *   calls) runs one at a time on `chain`. Each request gets an operation id; the latest wins and
 *   older ones stop at their next step (`Superseded`).
 * - A change is setSource then show (ADR 0002). If the TV rejects a call, the reverse order is
 *   tried once and the order that worked is remembered for the session.
 * - A timeout is not a rejection: the TV may still complete the call. The change fails at once,
 *   without trying the reverse order, and the call stays watched (`onLateCall`), because a late
 *   setSource can switch the picture after the app gave up on it.
 * - Signal and the TV's active input are polled while the app is visible, after a grace period,
 *   plus the resolution listener. `unknown` is never treated as `absent`, `absent` is debounced,
 *   and neither a lost signal nor a mismatch with what the TV reports ever changes the input.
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
import type { MonitorPlatform, WindowRect } from '../platform/contracts';
import { describeError, inputLabel, withTimeout, type LateOutcome } from '../platform/normalize';
import { InputMismatch } from './input-mismatch';
import { Poller } from './poller';
import type { Settings } from './settings';
import { SignalDebounce, type SignalReading } from './signal-debounce';

export type CallOrder = 'source-then-show' | 'show-then-source';
/** `idle`: nothing selected (no input connected). `error`: the last discovery or change failed. */
export type Phase = 'starting' | 'switching' | 'active' | 'idle' | 'error';
/** `reconcile`: the shown input applied again after an older setSource completed late. */
export type SwitchReason = 'startup' | 'user' | 'resume' | 'reconcile';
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
  /**
   * Another HDMI than `current` that the TV reported in two consecutive polls while `active`.
   * Only reported: the app never changes input because of it.
   */
  readonly inputMismatch: SourceId | null;
  /** Signal to show: `absent` only once confirmed by the debounce. */
  readonly signal: SignalState;
  /** True while an `absent` read waits for the debounce; `signal` keeps the previous value. */
  readonly signalConfirming: boolean;
  /** True from a successful change until the first signal is known (grace period). */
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
  /** The TV reports another HDMI than the shown one, in two consecutive polls. */
  | { kind: 'input-mismatch'; reported: SourceId; expected: SourceId }
  /** A failure outside input changes: discovery, native viewer, exit. */
  | { kind: 'error'; error: PlatformError };

export interface ControllerTiming {
  /** Limit for every platform call (arn0-tv uses 8 s, ADR 0002). */
  callTimeoutMs: number;
  /** Wait after a change before reading the signal (Padthru uses 1.5 s, ADR 0002). */
  signalGraceMs: number;
  pollIntervalMs: number;
  /** A lost signal is shown only once it lasts this long, over two reads at least. */
  signalAbsentDebounceMs: number;
}

export const DEFAULT_TIMING: ControllerTiming = {
  callTimeoutMs: 8000,
  signalGraceMs: 1500,
  pollIntervalMs: 3000,
  signalAbsentDebounceMs: 2000,
};

export const INITIAL_STATE: ControllerState = {
  phase: 'starting',
  inputs: [],
  current: null,
  target: null,
  switchReason: null,
  platformInput: null,
  inputMismatch: null,
  signal: 'unknown',
  signalConfirming: false,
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
  reconcile: 'reaplicación tras un setSource tardío',
};

/** One requested input change. */
interface Change {
  readonly op: number;
  readonly id: SourceId;
  readonly reason: SwitchReason;
  readonly requestedAt: number;
}

/** The two calls that change the screen. */
type ScreenCall = 'selectInput' | 'showVideo';

/** A setSource or show() made for a change, kept in case it completes after its timeout. */
interface ScreenCallRecord extends Change {
  readonly operation: ScreenCall;
  readonly order: CallOrder;
  readonly startedAt: number;
}

const CALL_LABELS: Record<ScreenCall, string> = { selectInput: 'setSource', showVideo: 'show()' };

function callsFor(order: CallOrder): readonly ScreenCall[] {
  return order === 'source-then-show' ? ['selectInput', 'showVideo'] : ['showVideo', 'selectInput'];
}

/** A setSource or show() that ran out of time: it may still complete, so it is not a rejection. */
function isScreenCallTimeout(error: PlatformError): boolean {
  return error.code === 'timeout' && (error.operation === 'selectInput' || error.operation === 'showVideo');
}

export class SourceController {
  private readonly platform: MonitorPlatform;
  private readonly settings: Settings;
  private readonly log: EventLog;
  private readonly timing: ControllerTiming;
  private readonly poller: Poller;
  private readonly signalDebounce: SignalDebounce;
  private readonly mismatch = new InputMismatch();
  private readonly stateListeners = new Set<(state: ControllerState) => void>();
  private readonly noticeListeners = new Set<(notice: ControllerNotice) => void>();
  /** Last error message per polled operation, to log changes instead of every failure. */
  private readonly pollErrors = new Map<string, string>();
  private state: ControllerState = INITIAL_STATE;
  private opSeq = 0;
  private chain: Promise<void> = Promise.resolve();
  private preferredOrder: CallOrder = 'source-then-show';
  /**
   * A timed-out setSource completed after the newest setSource had started, so the TV may show
   * its input instead of the chosen one. Cleared when another setSource starts.
   */
  private lateSourceLanded = false;
  /** Discovery failed: when polling reads the list again, startup resumes unless the user chose. */
  private resumeStartupOnRecovery = false;
  private unsubscribeVideo: (() => void) | null = null;
  private videoEventPending = false;
  private started = false;
  private disposed = false;

  constructor(
    platform: MonitorPlatform,
    settings: Settings,
    log: EventLog,
    timing: ControllerTiming = DEFAULT_TIMING,
  ) {
    this.platform = platform;
    this.settings = settings;
    this.log = log;
    this.timing = timing;
    this.poller = new Poller((isCurrent) => this.poll(isCurrent), timing.pollIntervalMs);
    this.signalDebounce = new SignalDebounce(timing.signalAbsentDebounceMs);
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
    await this.readInputs();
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
    const target = this.intendedInput();
    if (target !== null) void this.requestSwitch(target, 'resume');
    else void this.discover();
  }

  /**
   * Hands the screen to the native TV viewer on the intended input. It is queued like a change:
   * pending changes are dropped, and its setSource never overlaps one that has not timed out.
   */
  openNativeViewer(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.opSeq += 1;
    const op = this.opSeq;
    const id = this.intendedInput();
    this.log.info(`Abriendo la TV nativa${id === null ? '' : ` en ${inputLabel(id)}`}`);
    return this.enqueue('TV nativa', () => this.runNativeViewer(op, id));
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
    this.resumeStartupOnRecovery = false;
    this.update({ phase: 'starting' });
    let inputs: InputSource[];
    try {
      inputs = await this.call('listInputs', () => this.platform.listInputs());
    } catch (error) {
      if (this.opSeq !== opAtStart || this.disposed) return;
      const failure = toPlatformError(error, 'listInputs');
      this.update({ phase: 'error', error: failure, target: null });
      this.fail('listInputs', failure, 'No se pudieron enumerar las entradas');
      // Polling keeps reading the list; startup resumes when it answers.
      this.resumeStartupOnRecovery = true;
      this.startPolling(this.timing.pollIntervalMs);
      return;
    }
    // The user chose an input while discovery was running: that choice wins.
    if (this.opSeq !== opAtStart || this.disposed) return;
    await this.startWith(inputs);
  }

  /** Startup selection: the saved input if it is still connected, else the first connected. */
  private async startWith(inputs: readonly InputSource[]): Promise<void> {
    this.setInputs(inputs);
    const last = this.settings.loadLastInput();
    if (last !== null) {
      const known = inputs.find((input) => input.id === last);
      const status = known === undefined ? 'ya no existe' : known.connected ? 'conectada' : 'desconectada';
      this.log.info(`Última entrada guardada: ${inputLabel(last)} (${status})`);
    }
    const pick = chooseStartupInput(inputs, last);
    if (pick === null) {
      this.update({ phase: 'idle', target: null, error: null });
      this.log.warn('No hay ninguna entrada HDMI conectada');
      this.emit({ kind: 'no-input' });
      this.startPolling(this.timing.pollIntervalMs);
      return;
    }
    await this.requestSwitch(pick, 'startup');
  }

  /** Input the user expects on screen: the one being changed to, else the last one shown. */
  private intendedInput(): SourceId | null {
    const { phase, target, current } = this.state;
    if (phase === 'switching' && target !== null) return target;
    return current ?? target;
  }

  private requestSwitch(id: SourceId, reason: SwitchReason): Promise<void> {
    if (this.disposed) return Promise.resolve();
    const change = this.beginSwitch(id, reason);
    return this.enqueue(`cambio #${String(change.op)}`, () => this.runSwitch(change));
  }

  /** Makes `id` the latest request and says so; the change itself runs in `runSwitch`. */
  private beginSwitch(id: SourceId, reason: SwitchReason): Change {
    this.opSeq += 1;
    // Any request, the user's included, replaces a startup still waiting for the input list.
    this.resumeStartupOnRecovery = false;
    const change: Change = { op: this.opSeq, id, reason, requestedAt: Date.now() };
    this.poller.stop();
    this.update({ phase: 'switching', target: id, switchReason: reason });
    this.log.info(`Cambio #${String(change.op)} a ${inputLabel(id)} (${REASON_LABELS[reason]})`);
    this.emit({ kind: 'switch-started', target: id, reason });
    return change;
  }

  /**
   * Runs `task` after everything queued before it. A change therefore waits for the previous
   * one to end, which takes at most the call timeout per step even if the TV never answers.
   * The chain never rejects, so one unexpected failure cannot block every later task.
   */
  private enqueue(label: string, task: () => Promise<void>): Promise<void> {
    this.chain = this.chain.then(task).catch((error: unknown) => {
      this.log.error(`Error interno (${label}): ${describeError(error)}`);
    });
    return this.chain;
  }

  private async runSwitch(change: Change): Promise<void> {
    const { op, id, reason } = change;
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

      const order = await this.applyInput(change);
      this.log.info(`${inputLabel(id)} mostrada con ${orderLabel(order)}`);
      this.completeSwitch(change, order);
    } catch (error) {
      if (error instanceof Superseded) {
        this.log.info(`Cambio #${String(op)} interrumpido por uno más reciente`);
        return;
      }
      this.failSwitch(change, toPlatformError(error, 'selectInput'));
    }
  }

  /**
   * setSource with the original source object and show(MAIN, BEHIND), in the order that works.
   * A rejection tries the reverse order once. A timeout does not: the call may still complete,
   * and a second setSource now would race with it.
   */
  private async applyInput(change: Change): Promise<CallOrder> {
    const orders: CallOrder[] =
      this.preferredOrder === 'source-then-show'
        ? ['source-then-show', 'show-then-source']
        : ['show-then-source', 'source-then-show'];
    let lastError: PlatformError | null = null;
    for (const order of orders) {
      try {
        for (const operation of callsFor(order)) await this.screenCall(change, order, operation);
        if (lastError !== null) {
          this.log.warn(`Funcionó ${orderLabel(order)} tras fallar ${orderLabel(orders[0] ?? order)}`);
        }
        return order;
      } catch (error) {
        if (error instanceof Superseded) throw error;
        const failure = toPlatformError(error, 'selectInput');
        if (isScreenCallTimeout(failure)) throw failure;
        lastError = failure;
        // Each order's own error stays in the event log; the thrown error carries the last one.
        this.log.warn(`Falló el orden ${orderLabel(order)}: ${describeError(failure)}`);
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

  /** One setSource or show() of a change. If it times out, `onLateCall` gets its late outcome. */
  private async screenCall(change: Change, order: CallOrder, operation: ScreenCall): Promise<void> {
    if (change.op !== this.opSeq) throw new Superseded();
    const record: ScreenCallRecord = { ...change, operation, order, startedAt: Date.now() };
    // From here on this setSource decides the input, even over a late one that landed earlier.
    if (operation === 'selectInput') this.lateSourceLanded = false;
    const run =
      operation === 'selectInput' ? () => this.platform.selectInput(change.id) : () => this.platform.showVideo();
    await this.step(change.op, operation, run, (outcome) => {
      this.onLateCall(record, outcome);
    });
  }

  private completeSwitch(change: Change, order: CallOrder): void {
    this.preferredOrder = order;
    this.settings.saveLastInput(change.id);
    this.signalDebounce.reset();
    this.mismatch.reset();
    this.update({
      phase: 'active',
      current: change.id,
      target: null,
      switchReason: null,
      error: null,
      callOrder: order,
      signal: 'unknown',
      signalConfirming: false,
      signalSettling: true,
      signalCheckedAt: null,
      platformInput: null,
      inputMismatch: null,
      video: null,
      rect: null,
    });
    this.emit({ kind: 'switched', input: change.id, order });
    this.startPolling(this.timing.signalGraceMs);
    void this.readWindowRect(change.op);
  }

  private failSwitch(change: Change, failure: PlatformError): void {
    this.update({ phase: 'error', target: change.id, error: failure });
    const watched = isScreenCallTimeout(failure) ? '. La llamada sigue vigilada por si la TV la completa tarde' : '';
    this.log.error(`No se pudo mostrar ${inputLabel(change.id)}: ${describeError(failure)}${watched}`);
    this.emit({ kind: 'switch-failed', target: change.id, error: failure });
    // Keep watching whatever the TV shows now; the diagnostics panel reports it.
    this.startPolling(this.timing.signalGraceMs);
  }

  /** A platform call inside change `op`; throws Superseded once a newer request exists. */
  private async step<T>(
    op: number,
    operation: string,
    run: () => Promise<T>,
    onLate?: (outcome: LateOutcome) => void,
  ): Promise<T> {
    if (op !== this.opSeq) throw new Superseded();
    let result: T;
    try {
      result = await this.call(operation, run, onLate);
    } catch (error) {
      if (op !== this.opSeq) throw new Superseded();
      throw error;
    }
    if (op !== this.opSeq) throw new Superseded();
    return result;
  }

  /** Every platform call: synchronous throws, timeout and normalisation. */
  private call<T>(operation: string, run: () => Promise<T>, onLate?: (outcome: LateOutcome) => void): Promise<T> {
    let promise: Promise<T>;
    try {
      promise = run();
    } catch (error) {
      return Promise.reject(toPlatformError(error, operation));
    }
    return withTimeout(promise, this.timing.callTimeoutMs, operation, onLate).catch((error: unknown) => {
      throw toPlatformError(error, operation);
    });
  }

  private async runNativeViewer(op: number, id: SourceId | null): Promise<void> {
    if (op !== this.opSeq) {
      this.log.info('Apertura de la TV nativa descartada: hay una petición más reciente');
      return;
    }
    let opened = false;
    try {
      await this.call('openNativeViewer', () => this.platform.openNativeViewer(id ?? undefined));
      opened = true;
    } catch (error) {
      this.fail('openNativeViewer', error, 'No se pudo abrir la TV nativa');
    }
    // A change this request interrupted has not finished. After a launch the app goes to the
    // background and resume() restores it; if the launch failed the app stays, so finish it now.
    const { phase, target, switchReason, suspended } = this.state;
    if (!opened && op === this.opSeq && !suspended && phase === 'switching' && target !== null) {
      void this.requestSwitch(target, switchReason ?? 'user');
    }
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

  // --- calls that completed after their timeout ----------------------------------------------

  /**
   * A setSource or show() that had timed out has completed. The TV may have changed the picture
   * after the app gave up, so:
   * a) if its change is still the latest request, finish that change (`finishLateChange`);
   * b) if a newer request exists and this was a setSource that worked, apply the newer input
   *    once more when nothing else is running (`reapplyAfterLateSource`). A re-application never
   *    triggers another one, so there is no loop; a remaining mismatch is reported by polling.
   * A late failure changes nothing.
   */
  private onLateCall(call: ScreenCallRecord, outcome: LateOutcome): void {
    if (this.disposed) return;
    const name = `${CALL_LABELS[call.operation]} de ${inputLabel(call.id)} (cambio #${String(call.op)})`;
    const took = formatSeconds(Date.now() - call.startedAt);
    if (!outcome.ok) {
      const error = describeError(toPlatformError(outcome.error, call.operation));
      this.log.warn(`${name} respondió tras ${took}, fuera de plazo, con error: ${error}`);
      return;
    }
    this.log.warn(`${name} terminó bien tras ${took}, fuera de plazo`);
    if (call.op === this.opSeq) {
      void this.enqueue(`cambio #${String(call.op)}`, () => this.finishLateChange(call));
      return;
    }
    // show() does not choose the input: a late one cannot leave the TV on another HDMI.
    if (call.operation !== 'selectInput') return;
    if (call.reason === 'reconcile') {
      this.log.warn(`No se reaplica otra vez: ${name} ya era una reaplicación`);
      return;
    }
    this.lateSourceLanded = true;
    void this.enqueue('reaplicación', () => this.reapplyAfterLateSource(call));
  }

  /** Case a): the change that timed out is still the latest request, and its call succeeded. */
  private async finishLateChange(call: ScreenCallRecord): Promise<void> {
    // Something newer was asked for, or the app is hidden (resume() applies the input then).
    if (call.op !== this.opSeq || this.state.suspended) return;
    const calls = callsFor(call.order);
    try {
      for (const operation of calls.slice(calls.indexOf(call.operation) + 1)) {
        await this.screenCall(call, call.order, operation);
      }
      const reported = await this.step(call.op, 'getActiveInput', () => this.platform.getActiveInput());
      if (reported !== call.id) {
        const shown = reported === null ? 'ninguna HDMI' : inputLabel(reported);
        this.log.warn(`El cambio a ${inputLabel(call.id)} no se confirma: la TV informa ${shown}`);
        return;
      }
    } catch (error) {
      if (error instanceof Superseded) return;
      this.log.warn(`No se pudo completar el cambio a ${inputLabel(call.id)}: ${describeError(toPlatformError(error, 'selectInput'))}`);
      return;
    }
    const total = formatSeconds(Date.now() - call.requestedAt);
    this.log.info(`${inputLabel(call.id)} mostrada con ${orderLabel(call.order)}, confirmada con getSource; el cambio tardó ${total}`);
    this.completeSwitch(call, call.order);
  }

  /** Case b): an older request's setSource completed late, maybe over the input shown now. */
  private async reapplyAfterLateSource(late: ScreenCallRecord): Promise<void> {
    // A setSource that started after the late one landed decides what is on screen.
    if (!this.lateSourceLanded) return;
    this.lateSourceLanded = false;
    const { phase, current, suspended } = this.state;
    // Hidden: resume() applies the intended input. Starting or switching: a newer change is
    // queued after this task and will apply its own input.
    if (suspended || this.disposed || phase === 'starting' || phase === 'switching') return;
    if (phase !== 'active' || current === null) {
      this.log.warn(`No se reaplica ninguna entrada tras el setSource tardío de ${inputLabel(late.id)}: el último cambio no terminó bien`);
      return;
    }
    if (current === late.id) return;
    this.log.warn(`El setSource tardío de ${inputLabel(late.id)} pudo cambiar la imagen: se reaplica ${inputLabel(current)} una vez`);
    await this.runSwitch(this.beginSwitch(current, 'reconcile'));
  }

  // --- signal and video ----------------------------------------------------------------------

  private startPolling(firstDelayMs: number): void {
    if (this.state.suspended || this.disposed) return;
    this.poller.start(firstDelayMs);
  }

  private async poll(isCurrent: () => boolean): Promise<void> {
    const { phase, current, suspended } = this.state;
    if (suspended || phase === 'switching' || phase === 'starting') return;
    if (current === null) await this.pollWithoutInput(isCurrent);
    else await this.pollShownInput(current, isCurrent);
  }

  /**
   * Nothing shown yet (no input connected, or every change failed). Keeps the list fresh so the
   * selector offers a newly connected cable, resumes a startup whose discovery failed, and after
   * a failure keeps reading what the TV shows, for the diagnostics panel.
   */
  private async pollWithoutInput(isCurrent: () => boolean): Promise<void> {
    const inputs = await this.readInputs();
    if (!isCurrent() || this.disposed) return;
    if (inputs !== null && this.resumeStartupOnRecovery) {
      this.resumeStartupOnRecovery = false;
      this.log.info('La lista de entradas responde de nuevo: se retoma el arranque');
      void this.startWith(inputs);
      return;
    }
    if (this.state.phase !== 'error') return;

    const [signal, platformInput] = await Promise.allSettled([
      this.call('getSignal', () => this.platform.getSignal()),
      this.call('getActiveInput', () => this.platform.getActiveInput()),
    ]);
    // dispose() and every request stop the poller, which makes isCurrent() false.
    if (!isCurrent()) return;
    const previous = this.state;
    const now = Date.now();
    const reading = this.signalDebounce.read(this.pollResult('getSignal', signal, 'unknown'), now);
    const reported = this.pollResult('getActiveInput', platformInput, previous.platformInput);
    this.update({
      platformInput: reported,
      signal: reading.signal,
      signalConfirming: reading.confirming,
      signalCheckedAt: now,
    });
    if (platformInput.status === 'fulfilled' && (reported !== previous.platformInput || previous.signalCheckedAt === null)) {
      this.log.info(`Sin entrada mostrada, la TV informa como fuente: ${reported === null ? 'ninguna HDMI' : inputLabel(reported)}`);
    }
    if (reading.signal !== previous.signal) {
      this.log.info(`Señal según la TV: ${signalLabel(previous.signal)} → ${signalLabel(reading.signal)}`);
    }
  }

  private async pollShownInput(current: SourceId, isCurrent: () => boolean): Promise<void> {
    const fromListener = this.videoEventPending;
    this.videoEventPending = false;
    const [signal, platformInput, video] = await Promise.allSettled([
      this.call('getSignal', () => this.platform.getSignal()),
      this.call('getActiveInput', () => this.platform.getActiveInput()),
      this.call('getVideoInfo', () => this.platform.getVideoInfo()),
    ]);
    if (!isCurrent() || this.disposed) return;

    const previous = this.state;
    const now = Date.now();
    const reading = this.signalDebounce.read(this.pollResult('getSignal', signal, 'unknown'), now);
    const reported = this.pollResult('getActiveInput', platformInput, previous.platformInput);
    const nextVideo = this.pollResult('getVideoInfo', video, null);
    // A failed read says nothing about a mismatch, so the previous verdict stays.
    let mismatch = previous.inputMismatch;
    if (previous.phase !== 'active') {
      this.mismatch.reset();
      mismatch = null;
    } else if (platformInput.status === 'fulfilled') {
      mismatch = this.mismatch.read(reported, current);
    }
    // After a change the first `absent` read keeps "checking" until the debounce decides.
    const settling = previous.signalSettling && reading.confirming;
    this.update({
      signal: reading.signal,
      signalConfirming: reading.confirming,
      signalSettling: settling,
      signalCheckedAt: now,
      platformInput: reported,
      inputMismatch: mismatch,
      video: nextVideo,
    });

    this.reportSignal(current, previous, reading, settling);
    this.reportInput(current, previous, platformInput.status === 'fulfilled', reported, mismatch);
    if (video.status === 'fulfilled' && !sameVideo(nextVideo, previous.video)) {
      const origin = fromListener ? 'evento de resolución' : 'sondeo';
      this.log.info(`Vídeo: ${describeVideo(nextVideo)} (${origin})`);
    }
  }

  /** Logs raw reads at once and notifies only the signal that is shown. */
  private reportSignal(current: SourceId, previous: ControllerState, reading: SignalReading, settling: boolean): void {
    const name = inputLabel(current);
    if (reading.confirming && !previous.signalConfirming) {
      const delay = formatSeconds(this.timing.signalAbsentDebounceMs);
      this.log.info(`Señal de ${name}: lectura «ausente»; se mostrará si sigue así ${delay} y otra lectura`);
    } else if (!reading.confirming && previous.signalConfirming && reading.signal !== 'absent') {
      this.log.info(`Señal de ${name}: lectura «${signalLabel(reading.signal)}»; la ausencia no se confirma`);
    }
    if (settling) return;
    if (previous.signalSettling) {
      this.log.info(`Señal de ${name} tras el cambio: ${signalLabel(reading.signal)}`);
      if (reading.signal === 'absent') this.emit({ kind: 'signal', signal: 'absent', previous: previous.signal });
    } else if (reading.signal !== previous.signal) {
      this.log.info(`Señal de ${name}: ${signalLabel(previous.signal)} → ${signalLabel(reading.signal)}`);
      this.emit({ kind: 'signal', signal: reading.signal, previous: previous.signal });
    }
  }

  /** What the TV reports as its source: logged when it changes, shown when it stays different. */
  private reportInput(
    current: SourceId,
    previous: ControllerState,
    read: boolean,
    reported: SourceId | null,
    mismatch: SourceId | null,
  ): void {
    const name = inputLabel(current);
    // The first read after a change always counts.
    const reportedChanged = previous.signalCheckedAt === null || reported !== previous.platformInput;
    if (read && reported !== current && reportedChanged) {
      const shown = reported === null ? 'ninguna HDMI' : inputLabel(reported);
      this.log.warn(`La TV informa como fuente activa ${shown}; la app eligió ${name}`);
    }
    if (mismatch === previous.inputMismatch) return;
    if (mismatch !== null) {
      this.log.warn(`La TV sigue informando ${inputLabel(mismatch)} en lugar de ${name}: se avisa en pantalla; la app no cambia de entrada sola`);
      this.emit({ kind: 'input-mismatch', reported: mismatch, expected: current });
    } else if (previous.inputMismatch !== null) {
      this.log.info(`La TV ya no informa ${inputLabel(previous.inputMismatch)} en lugar de ${name}`);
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

  /** Reads the input list into the state. Returns null on failure, which is logged. */
  private async readInputs(): Promise<InputSource[] | null> {
    try {
      const inputs = await this.call('listInputs', () => this.platform.listInputs());
      this.pollErrors.delete('listInputs');
      this.setInputs(inputs);
      return inputs;
    } catch (error) {
      this.logPollError('listInputs', error);
      return null;
    }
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

/** Milliseconds as seconds with one decimal at most: 9050 -> `9,1 s`. */
function formatSeconds(ms: number): string {
  return `${String(Math.round(ms / 100) / 10).replace('.', ',')} s`;
}
