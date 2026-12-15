import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_STATE, type ControllerState } from '../../app/src/core/source-controller';
import { EventLog } from '../../app/src/diagnostics/logger';
import { PlatformError } from '../../app/src/platform/contracts';
import { formatAgo, OsdView, statusText } from '../../app/src/ui/osd';
import { OsdModel, type OsdSnapshot } from '../../app/src/ui/osd-model';
import { input } from '../fixtures/scripted-platform';

const BUILD = { version: '0.1.0', builtAt: '2026-12-15 10:00 UTC', platform: 'tizen', userAgent: 'UA' };

let root: HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="app"></div>';
  const element = document.getElementById('app');
  if (element === null) throw new Error('no root');
  root = element;
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function state(patch: Partial<ControllerState> = {}): ControllerState {
  return { ...INITIAL_STATE, inputs: [input(1), input(2), input(3, false)], ...patch };
}

function snapshot(patch: Partial<OsdSnapshot> = {}): OsdSnapshot {
  return {
    view: 'hidden',
    items: [{ kind: 'input', id: 'HDMI:1' }, { kind: 'input', id: 'HDMI:2' }, { kind: 'diagnostics' }],
    focus: 0,
    dialogOpen: false,
    dialogFocus: 'continue',
    diagnosticsPinned: false,
    errorNotice: null,
    ...patch,
  };
}

/** Elements under #app that are rendered (no `hidden` on them or an ancestor below #app). */
function visiblePanels(): string[] {
  return [...root.children].filter((child) => !(child as HTMLElement).hidden).map((child) => child.className);
}

function render(view: OsdView, s: ControllerState, osd: OsdSnapshot, log = new EventLog({ console: null })): void {
  view.render(s, osd, log, Date.now());
}

describe('OsdView', () => {
  it('paints nothing before the first render and at rest', () => {
    const view = new OsdView(root, BUILD);
    expect(visiblePanels()).toEqual([]);
    render(view, state({ phase: 'active', current: 'HDMI:1', signal: 'present' }), snapshot());
    expect(visiblePanels()).toEqual([]);
    expect(root.querySelectorAll('.osd, .diag, .dialog')).toHaveLength(3);
  });

  it('the status view shows one line and no list', () => {
    const view = new OsdView(root, BUILD);
    render(view, state({ phase: 'active', current: 'HDMI:2', signal: 'present', video: { width: 3840, height: 2160, reportedHz: 165, rawFrequency: 16500 } }), snapshot({ view: 'status' }));
    expect(visiblePanels()).toEqual(['osd']);
    expect(root.querySelector('.osd-title')?.textContent).toBe('HDMI 2 · señal presente');
    expect(root.querySelector('.osd-detail')?.textContent).toBe('3840×2160 · 165 Hz (señal)');
    expect(root.querySelector<HTMLElement>('.osd-list')?.hidden).toBe(true);
  });

  it('the selector marks the focused and the active input', () => {
    const view = new OsdView(root, BUILD);
    render(view, state({ phase: 'active', current: 'HDMI:1' }), snapshot({ view: 'selector', focus: 1 }));
    const rows = [...root.querySelectorAll('.osd-list .osd-item')];
    expect(rows).toHaveLength(3);
    expect(rows[1]?.classList.contains('is-focused')).toBe(true);
    expect(rows[0]?.classList.contains('is-active')).toBe(true);
    expect(rows[0]?.querySelector('.osd-state')?.textContent).toBe('conectada · activa');
    expect(rows[2]?.textContent).toContain('Diagnóstico');
  });

  it('the dialog offers Seguir, Abrir TV nativa and Salir, with the focus on Seguir', () => {
    const model = new OsdModel({ selectInput: vi.fn(), refreshInputs: vi.fn(), openNativeViewer: vi.fn(), exit: vi.fn() });
    model.setControllerState(state({ phase: 'active', current: 'HDMI:1' }));
    model.handle('back'); // status -> hidden
    model.handle('back'); // hidden -> dialog
    const view = new OsdView(root, BUILD);
    render(view, state({ phase: 'active', current: 'HDMI:1' }), model.snapshot());
    expect(visiblePanels()).toEqual(['dialog']);
    const rows = [...root.querySelectorAll('.dialog-list .osd-item')];
    expect(rows.map((row) => row.querySelector('.osd-name')?.textContent)).toEqual(['Seguir', 'Abrir TV nativa', 'Salir']);
    expect(rows.map((row) => row.classList.contains('is-focused'))).toEqual([true, false, false]);
  });

  it('platform text is rendered as text, never as HTML', () => {
    const view = new OsdView(root, BUILD);
    const error = new PlatformError('unknown', 'tvwindow.setSource', '<img src=x onerror="alert(1)">', '<b>X</b>');
    render(view, state({ phase: 'active' }), snapshot({ view: 'status', errorNotice: error }));
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('b')).toBeNull();
    expect(root.querySelector('.osd-detail')?.textContent).toContain('<img src=x');
  });

  it('pinned diagnostics show the reported input next to the chosen one, and stay when the OSD hides', () => {
    const view = new OsdView(root, BUILD);
    const log = new EventLog({ console: null });
    log.error('setSource failed');
    render(view, state({ phase: 'active', current: 'HDMI:2', platformInput: 'HDMI:1', signalSettling: false, signal: 'unknown', signalCheckedAt: Date.now() - 12_000 }), snapshot({ diagnosticsPinned: true }), log);
    expect(visiblePanels()).toEqual(['diag']);
    const text = root.querySelector('.diag')?.textContent ?? '';
    expect(text).toContain('TV informaHDMI 1');
    expect(text).toContain('EntradaHDMI 2');
    expect(text).toContain('desconocida (leída hace 12 s)');
    expect(text).toContain('setSource failed');
    expect(text).toContain('no la frecuencia real del panel');
  });
});

describe('statusText', () => {
  const none = snapshot();

  it('unknown signal is "señal desconocida", never "sin señal"', () => {
    const text = statusText(state({ phase: 'active', current: 'HDMI:1', signal: 'unknown' }), none);
    expect(text).toEqual({ title: 'HDMI 1 · señal desconocida', detail: null, tone: 'normal' });
  });

  it('absent signal is a warning without stale video details', () => {
    const text = statusText(
      state({ phase: 'active', current: 'HDMI:1', signal: 'absent', video: { width: 1920, height: 1080, reportedHz: 60, rawFrequency: 60 } }),
      none,
    );
    expect(text).toEqual({ title: 'HDMI 1 · sin señal', detail: null, tone: 'warn' });
  });

  it('the grace period reads "comprobando señal…"', () => {
    expect(statusText(state({ phase: 'active', current: 'HDMI:1', signalSettling: true }), none).title).toBe('HDMI 1 · comprobando señal…');
  });

  it('changes say whether they restore or switch', () => {
    expect(statusText(state({ phase: 'switching', target: 'HDMI:2', switchReason: 'resume' }), none).title).toBe('Restaurando HDMI 2…');
    expect(statusText(state({ phase: 'switching', target: 'HDMI:2', switchReason: 'user' }), none).title).toBe('Cambiando a HDMI 2…');
  });

  it('errors name what failed', () => {
    const listing = new PlatformError('timeout', 'listInputs', 'Sin respuesta tras 8 s');
    expect(statusText(state({ phase: 'error', error: listing }), none).title).toBe('No se pudieron leer las entradas HDMI');
    const systeminfo = new PlatformError('permission-denied', 'systeminfo.getPropertyValue(VIDEOSOURCE)', 'x', 'SecurityError');
    expect(statusText(state({ phase: 'error', error: systeminfo }), none).title).toBe('No se pudieron leer las entradas HDMI');
    const change = new PlatformError('timeout', 'tvwindow.setSource', 'x');
    expect(statusText(state({ phase: 'error', target: 'HDMI:2', error: change }), none)).toMatchObject({ title: 'No se pudo mostrar HDMI 2', tone: 'error' });
    const noTizen = new PlatformError('not-supported', 'tizen', 'El objeto global tizen no existe');
    expect(statusText(state({ phase: 'error', error: noTizen }), none).title).toBe('La app no puede usar las APIs de la TV');
  });

  it('an error notice takes precedence over the phase', () => {
    const notice = new PlatformError('not-supported', 'application.launch(org.tizen.tv-viewer)', 'NotFoundError', 'NotFoundError');
    expect(statusText(state({ phase: 'active', current: 'HDMI:1' }), snapshot({ errorNotice: notice }))).toMatchObject({ title: 'Error', tone: 'error' });
  });
});

describe('formatAgo', () => {
  it.each([
    [-5, 'ahora'],
    [999, 'ahora'],
    [1000, 'hace 1 s'],
    [59_999, 'hace 59 s'],
    [60_000, 'hace 1 min'],
    [3_600_000, 'hace 1 h'],
  ])('%d ms is "%s"', (ms, text) => {
    expect(formatAgo(ms)).toBe(text);
  });
});
