/**
 * Renders OsdModel snapshots and controller state into the DOM. No logic of its own: what is
 * visible and focused is decided in osd-model.ts.
 *
 * Every panel uses the `hidden` attribute, so at rest nothing is painted over the video plane.
 * Text comes from the platform verbatim, so it is always set with textContent, never as HTML.
 */
import {
  formatHz,
  orderLabel,
  signalLabel,
  type ControllerState,
  type Phase,
} from '../core/source-controller';
import type { EventLog, LogEntry } from '../diagnostics/logger';
import { describeError, inputLabel } from '../platform/normalize';
import type { DialogOption, OsdSnapshot, SelectorItem } from './osd-model';

export interface BuildInfo {
  version: string;
  builtAt: string;
  platform: string;
  userAgent: string;
}

export type Tone = 'normal' | 'warn' | 'error';

export interface StatusText {
  title: string;
  detail: string | null;
  tone: Tone;
}

const PHASE_LABELS: Record<Phase, string> = {
  starting: 'iniciando',
  switching: 'cambiando de entrada',
  active: 'mostrando entrada',
  idle: 'sin entrada',
  error: 'error',
};

const DIALOG_LABELS: Record<DialogOption, string> = {
  continue: 'Seguir',
  native: 'Abrir TV nativa',
  exit: 'Salir',
};

/** The status line on top of the OSD. */
export function statusText(state: ControllerState, osd: OsdSnapshot): StatusText {
  if (osd.errorNotice !== null) {
    return { title: 'Error', detail: describeError(osd.errorNotice), tone: 'error' };
  }
  switch (state.phase) {
    case 'starting':
      return { title: 'Iniciando…', detail: 'Buscando entradas HDMI', tone: 'normal' };
    case 'switching': {
      const name = state.target === null ? 'la entrada' : inputLabel(state.target);
      const restoring = state.switchReason === 'resume' || state.switchReason === 'reconcile';
      const detail =
        state.switchReason === 'reconcile' ? 'Un cambio anterior terminó tarde y pudo cambiar la imagen' : null;
      return { title: `${restoring ? 'Restaurando' : 'Cambiando a'} ${name}…`, detail, tone: 'normal' };
    }
    case 'idle':
      return {
        title: 'No hay ninguna entrada HDMI conectada',
        detail: 'Conecta un equipo y elige una entrada.',
        tone: 'warn',
      };
    case 'error': {
      let title: string;
      if (state.target !== null) title = `No se pudo mostrar ${inputLabel(state.target)}`;
      else if (state.error?.operation === 'listInputs' || state.error?.operation.startsWith('systeminfo') === true) {
        title = 'No se pudieron leer las entradas HDMI';
      } else title = 'La app no puede usar las APIs de la TV';
      const detail = state.error === null ? null : describeError(state.error);
      return { title, detail, tone: 'error' };
    }
    case 'active': {
      // Never claim the chosen input while the TV reports another one.
      const reported = state.platformInput;
      if (state.current !== null && reported !== null && reported !== state.current) {
        return {
          title: `La TV informa ${inputLabel(reported)}, no la entrada elegida`,
          detail: `Elegida: ${inputLabel(state.current)}. La app no cambia de entrada sola: elígela en el selector.`,
          tone: 'warn',
        };
      }
      const name = state.current === null ? 'Entrada' : inputLabel(state.current);
      let signal: string;
      if (state.signalSettling) signal = 'comprobando señal…';
      else if (state.signal === 'present') signal = 'señal presente';
      else if (state.signal === 'absent') signal = 'sin señal';
      else signal = 'señal desconocida';
      const video = state.video;
      const detail =
        video === null || state.signal === 'absent'
          ? null
          : `${String(video.width)}×${String(video.height)} · ${formatHz(video.reportedHz)} Hz (señal)`;
      return { title: `${name} · ${signal}`, detail, tone: state.signal === 'absent' ? 'warn' : 'normal' };
    }
  }
}

/** e.g. `hace 12 s`. */
export function formatAgo(elapsedMs: number): string {
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
  if (seconds < 1) return 'ahora';
  if (seconds < 60) return `hace ${String(seconds)} s`;
  if (seconds < 3600) return `hace ${String(Math.floor(seconds / 60))} min`;
  return `hace ${String(Math.floor(seconds / 3600))} h`;
}

function itemState(item: SelectorItem, state: ControllerState): string {
  if (item.kind !== 'input') return '';
  const input = state.inputs.find((candidate) => candidate.id === item.id);
  const parts = [input?.connected === true ? 'conectada' : 'desconectada'];
  const reportedElsewhere = state.platformInput !== null && state.platformInput !== state.current;
  if (item.id === state.current) parts.push(reportedElsewhere ? 'elegida' : 'activa');
  if (reportedElsewhere && item.id === state.platformInput) parts.push('la TV informa esta');
  if (item.id === state.target && state.phase === 'switching') parts.push('cambiando…');
  if (item.id === state.target && state.phase === 'error') parts.push('error');
  return parts.join(' · ');
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== undefined) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function setVisible(element: HTMLElement, visible: boolean): void {
  if (element.hidden === visible) element.hidden = !visible;
}

export class OsdView {
  private readonly build: BuildInfo;
  private readonly osd = el('section', 'osd');
  private readonly title = el('p', 'osd-title');
  private readonly detail = el('p', 'osd-detail');
  private readonly list = el('ul', 'osd-list');
  private readonly hint = el('p', 'osd-hint');
  private readonly dialog = el('section', 'dialog');
  private readonly dialogTitle = el('p', 'dialog-title');
  private readonly dialogNote = el('p', 'osd-detail');
  private readonly dialogList = el('ul', 'dialog-list');
  private readonly dialogHint = el('p', 'osd-hint');
  private readonly diagnostics = el('aside', 'diag');

  constructor(root: HTMLElement, build: BuildInfo) {
    this.build = build;
    this.osd.setAttribute('role', 'status');
    this.osd.append(this.title, this.detail, this.list, this.hint);
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.append(this.dialogTitle, this.dialogNote, this.dialogList, this.dialogHint);
    for (const element of [this.osd, this.dialog, this.diagnostics]) element.hidden = true;
    root.append(this.osd, this.diagnostics, this.dialog);
  }

  render(state: ControllerState, osd: OsdSnapshot, log: EventLog, now: number): void {
    this.renderOsd(state, osd);
    this.renderDialog(osd);
    setVisible(this.diagnostics, osd.diagnosticsPinned);
    if (osd.diagnosticsPinned) this.renderDiagnostics(state, log, now);
  }

  private renderOsd(state: ControllerState, osd: OsdSnapshot): void {
    setVisible(this.osd, osd.view !== 'hidden');
    if (osd.view === 'hidden') return;
    const status = statusText(state, osd);
    this.osd.dataset['tone'] = status.tone;
    this.title.textContent = status.title;
    this.detail.textContent = status.detail ?? '';
    setVisible(this.detail, status.detail !== null);

    const selector = osd.view === 'selector';
    setVisible(this.list, selector);
    this.hint.textContent = selector ? '▲▼ mover · OK elegir · Volver cerrar' : 'OK entradas · Volver cerrar';
    if (!selector) return;
    this.list.textContent = '';
    osd.items.forEach((item, index) => {
      const focused = index === osd.focus;
      const active = item.kind === 'input' && item.id === state.current;
      const row = el('li', 'osd-item');
      row.classList.toggle('is-focused', focused);
      row.classList.toggle('is-active', active);
      const name =
        item.kind === 'input'
          ? inputLabel(item.id)
          : `Diagnóstico: ${osd.diagnosticsPinned ? 'ocultar' : 'mostrar fijo'}`;
      row.append(
        el('span', 'osd-mark', focused ? '▶' : active ? '●' : ''),
        el('span', 'osd-name', name),
        el('span', 'osd-state', itemState(item, state)),
      );
      this.list.append(row);
    });
  }

  private renderDialog(osd: OsdSnapshot): void {
    setVisible(this.dialog, osd.dialogOpen);
    if (!osd.dialogOpen) return;
    if (osd.canLeave) {
      this.dialogTitle.textContent = '¿Salir de Monitor Mode?';
      this.dialogHint.textContent = '▲▼ mover · OK elegir · Volver: seguir';
    } else {
      // Without a platform the app can neither open the native TV nor close itself.
      this.dialogTitle.textContent = 'La app no puede cerrarse sola en esta TV';
      this.dialogHint.textContent = 'OK o Volver: seguir';
    }
    this.dialogNote.textContent = osd.canLeave ? '' : 'Para salir, pulsa el botón Home (casa) del mando.';
    setVisible(this.dialogNote, !osd.canLeave);
    this.dialogList.textContent = '';
    for (const option of osd.dialogOptions) {
      const focused = option === osd.dialogFocus;
      const row = el('li', 'osd-item');
      row.classList.toggle('is-focused', focused);
      row.append(el('span', 'osd-mark', focused ? '▶' : ''), el('span', 'osd-name', DIALOG_LABELS[option]));
      this.dialogList.append(row);
    }
  }

  private renderDiagnostics(state: ControllerState, log: EventLog, now: number): void {
    const device = state.device;
    const show = (value: string | null | undefined): string => value ?? 'no disponible';
    const video = state.video;
    const rect = state.rect;
    let signal = signalLabel(state.signal);
    if (state.signalSettling) signal = 'comprobando (margen tras el cambio)';
    else if (state.signalCheckedAt !== null) signal += ` (leída ${formatAgo(now - state.signalCheckedAt)})`;
    if (state.signalConfirming) signal += ' · última lectura: ausente, pendiente de confirmar';
    let reported = state.platformInput === null ? '—' : inputLabel(state.platformInput);
    if (state.inputMismatch !== null) reported += ' (distinta de la elegida en 2 lecturas seguidas)';
    else if (state.platformInput !== null && state.current !== null && state.platformInput !== state.current) {
      reported += ' (distinta de la elegida)';
    }
    let screenSaver: string;
    if (state.screenSaver === 'pending') screenSaver = 'pendiente';
    else if (state.screenSaver === 'disabled') screenSaver = 'desactivado (la TV aceptó la llamada)';
    else screenSaver = `no desactivado: ${show(state.screenSaverError)}`;
    const target = state.phase === 'switching' && state.target !== null ? ` → ${inputLabel(state.target)}` : '';

    const rows: [string, string][] = [
      ['Plataforma', this.build.platform],
      ['Estado', PHASE_LABELS[state.phase] + (state.suspended ? ' (app oculta)' : '')],
      ['Entrada', `${state.current === null ? '—' : inputLabel(state.current)}${target}`],
      ['TV informa', reported],
      ['Señal', signal],
      ['Resolución', video === null ? 'sin datos' : `${String(video.width)}×${String(video.height)}`],
      ['Frecuencia', video === null ? 'sin datos' : `${formatHz(video.reportedHz)} Hz (bruto ${String(video.rawFrequency)})`],
      ['Orden usado', state.callOrder === null ? '—' : orderLabel(state.callOrder)],
      ['Rect. pedido', rect?.requested?.join(' ') ?? '—'],
      ['Rect. efectivo', rect === null ? '—' : `${rect.effective.join(' ')} (getRect)`],
      ['Viewport HTML', `${String(window.innerWidth)}×${String(window.innerHeight)} @${String(window.devicePixelRatio)}x`],
      ['Salvapantallas', screenSaver],
      ['Tizen', show(device?.tizenVersion)],
      ['Chromium', show(device?.chromiumVersion)],
      ['Modelo', show(device?.model)],
      ['Firmware', show(device?.firmware)],
      ['App', `${this.build.version} (build ${this.build.builtAt})`],
      ['User agent', this.build.userAgent],
    ];

    const list = el('dl', 'diag-grid');
    for (const [label, value] of rows) list.append(el('dt', undefined, label), el('dd', undefined, value));
    this.diagnostics.textContent = '';
    this.diagnostics.append(
      el('h2', 'diag-title', 'Diagnóstico'),
      list,
      el('p', 'diag-note', 'Resolución y Hz son los de la señal HDMI según la API, no la frecuencia real del panel.'),
      el('h2', 'diag-title', 'Últimos errores'),
      this.renderEntries(log.errors().slice(-4), now, 'Ninguno'),
      el('h2', 'diag-title', 'Últimos eventos'),
      this.renderEntries(log.entries().slice(-8), now, 'Ninguno'),
    );
  }

  private renderEntries(entries: readonly LogEntry[], now: number, empty: string): HTMLElement {
    const list = el('ol', 'diag-log');
    if (entries.length === 0) list.append(el('li', undefined, empty));
    for (const entry of [...entries].reverse()) {
      const row = el('li', `is-${entry.level}`);
      row.append(el('span', 'diag-ago', formatAgo(now - entry.at)), el('span', undefined, entry.message));
      list.append(row);
    }
    return list;
  }
}
