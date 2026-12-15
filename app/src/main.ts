/**
 * P0-03 HDMI prototype: wires the platform, the controller, the OSD and the remote together.
 * Logic lives in core/ and ui/osd-model.ts; this file only owns DOM events and timers.
 *
 * Platform choice: the Tizen adapter whenever the `tizen` global exists. Without it, a TV user
 * agent is an error shown on screen; only a desktop browser gets the mock (AGENTS.md).
 */
import './ui/styles.css';
import { browserStorage, Settings } from './core/settings';
import { INITIAL_STATE, SourceController } from './core/source-controller';
import { EventLog } from './diagnostics/logger';
import { PlatformError } from './platform/contracts';
import type { MonitorPlatform } from './platform/contracts';
import { createMockPlatform, parseMockScenarios } from './platform/mock-adapter';
import { describeError, isTizenUserAgent } from './platform/normalize';
import { createTizenPlatform } from './platform/tizen-adapter';
import { OsdView } from './ui/osd';
import { OsdModel, type OsdHost } from './ui/osd-model';
import { RemoteInput } from './ui/remote-navigation';

/** Relative times in the diagnostics panel are refreshed at this pace while it is visible. */
const DIAGNOSTICS_REFRESH_MS = 1000;

const log = new EventLog();

window.addEventListener('error', (event) => {
  log.error(`Error no capturado: ${event.message} (${event.filename}:${String(event.lineno)})`);
});
window.addEventListener('unhandledrejection', (event) => {
  log.error(`Promesa rechazada sin capturar: ${describeError(event.reason)}`);
});

type PlatformChoice =
  | { ok: true; platform: MonitorPlatform; label: string }
  | { ok: false; error: PlatformError };

function choosePlatform(root: HTMLElement): PlatformChoice {
  const report = (message: string): void => {
    log.warn(message);
  };
  try {
    const tizen = createTizenPlatform({ report });
    if (tizen !== null) return { ok: true, platform: tizen, label: 'tizen' };
  } catch (error) {
    return { ok: false, error: new PlatformError('unknown', 'createTizenPlatform', describeError(error)) };
  }
  if (isTizenUserAgent(navigator.userAgent)) {
    const message = 'El objeto global tizen no existe: no se pueden usar las APIs de la TV';
    return { ok: false, error: new PlatformError('not-supported', 'tizen', message) };
  }
  const selection = parseMockScenarios(window.location.search);
  if (selection.unknown.length > 0) log.warn(`Escenarios simulados desconocidos: ${selection.unknown.join(', ')}`);
  const plane = document.createElement('div');
  plane.className = 'mock-plane';
  root.before(plane);
  const platform = createMockPlatform({ scenarios: selection.scenarios, plane, report });
  const scenarios = [...selection.scenarios].join(', ');
  return { ok: true, platform, label: `simulación (escenarios: ${scenarios === '' ? 'ninguno' : scenarios})` };
}

function boot(): void {
  const root = document.getElementById('app');
  if (root === null) throw new Error('Missing #app element: the script ran before the DOM was parsed.');

  log.info(`Monitor Mode ${__APP_VERSION__} (build ${__BUILD_TIME__})`);
  const choice = choosePlatform(root);
  const controller = choice.ok
    ? new SourceController(choice.platform, new Settings(browserStorage(), (message) => { log.warn(message); }), log)
    : null;
  if (!choice.ok) log.error(describeError(choice.error));

  const noop = (): void => undefined;
  const host: OsdHost =
    controller === null
      ? { selectInput: noop, refreshInputs: noop, openNativeViewer: noop, exit: noop }
      : {
          selectInput: (id) => { void controller.selectInput(id); },
          refreshInputs: () => { void controller.refreshInputs(); },
          openNativeViewer: () => { void controller.openNativeViewer(); },
          exit: () => { controller.exit(); },
        };
  // Without a platform the exit dialog offers no action that would do nothing: it says to use Home.
  const model = new OsdModel(host, { canLeave: controller !== null });
  const view = new OsdView(root, {
    version: __APP_VERSION__,
    builtAt: __BUILD_TIME__,
    platform: choice.ok ? choice.label : 'no disponible',
    userAgent: navigator.userAgent,
  });
  // Without a platform the OSD still explains why, through a fixed error state.
  const fallbackState = choice.ok ? INITIAL_STATE : { ...INITIAL_STATE, phase: 'error' as const, error: choice.error };
  const state = () => controller?.getState() ?? fallbackState;

  let renderQueued = false;
  const render = (): void => {
    renderQueued = false;
    view.render(state(), model.snapshot(), log, Date.now());
  };
  const scheduleRender = (): void => {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(render, 0);
  };

  model.setControllerState(state());
  if (controller !== null) {
    controller.subscribe((next) => { model.setControllerState(next); });
    controller.onNotice((notice) => { model.notify(notice); });
    controller.subscribe(scheduleRender);
  }
  model.subscribe(scheduleRender);
  log.subscribe(scheduleRender);

  let refreshTimer: ReturnType<typeof setInterval> | null = null;
  const startRefresh = (): void => {
    refreshTimer ??= setInterval(() => {
      if (model.snapshot().diagnosticsPinned) scheduleRender();
    }, DIAGNOSTICS_REFRESH_MS);
  };
  const stopRefresh = (): void => {
    if (refreshTimer !== null) clearInterval(refreshTimer);
    refreshTimer = null;
  };

  const remote = new RemoteInput({
    onAction: (action) => { model.handle(action); },
    report: (message) => { log.info(message); },
  });
  document.addEventListener('keydown', (event) => {
    if (remote.keyDown(event)) event.preventDefault();
  });
  document.addEventListener('keyup', (event) => {
    if (remote.keyUp(event)) event.preventDefault();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      remote.reset();
      stopRefresh();
      model.suspend();
      controller?.suspend();
    } else {
      model.resume();
      controller?.resume();
      startRefresh();
    }
  });

  startRefresh();
  render();
  if (controller !== null) void controller.start();
}

boot();
