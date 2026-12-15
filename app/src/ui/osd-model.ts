/**
 * What the OSD shows and where the focus is, without the DOM. osd.ts only renders snapshots.
 *
 * Views: `hidden` (nothing painted over the video), `status` (one status line) and `selector`
 * (status line plus the input list). The exit dialog and the pinned diagnostics panel are
 * orthogonal to the view. The OSD hides itself after `autoHideMs`, except while the controller
 * is busy or failed, an error is shown, or the dialog is open.
 *
 * Remote contract (docs/product.md §4, P0 decisions):
 *   OK      hidden/status: open the selector · selector: confirm · dialog: activate
 *   Up/Down selector and dialog: move the focus (clamped) · otherwise nothing
 *   Back    dialog: close it · OSD visible: hide it · OSD hidden: open the exit dialog
 */
import type { ControllerNotice, ControllerState } from '../core/source-controller';
import type { PlatformError, SourceId } from '../platform/contracts';
import type { RemoteAction } from './remote-navigation';

export type OsdView = 'hidden' | 'status' | 'selector';

export type SelectorItem = { kind: 'input'; id: SourceId } | { kind: 'diagnostics' };

export const DIALOG_OPTIONS = ['continue', 'native', 'exit'] as const;
export type DialogOption = (typeof DIALOG_OPTIONS)[number];
/** Without a platform the app cannot open the native TV or close itself: only "continue". */
const STAY_OPTIONS: readonly DialogOption[] = ['continue'];

export interface OsdSnapshot {
  readonly view: OsdView;
  readonly items: readonly SelectorItem[];
  /** Index in `items`; meaningful only while the selector is open. */
  readonly focus: number;
  readonly dialogOpen: boolean;
  readonly dialogFocus: DialogOption;
  /** Options the dialog offers, in order. */
  readonly dialogOptions: readonly DialogOption[];
  /**
   * False when the app has no platform (a TV without `tizen`): the dialog offers no action that
   * would do nothing and tells the user to leave with Home instead.
   */
  readonly canLeave: boolean;
  readonly diagnosticsPinned: boolean;
  /** Failure outside input changes (native viewer, exit, discovery), shown until dismissed. */
  readonly errorNotice: PlatformError | null;
}

/** What the OSD asks of the rest of the app. */
export interface OsdHost {
  selectInput(id: SourceId): void;
  refreshInputs(): void;
  openNativeViewer(): void;
  exit(): void;
}

export interface OsdOptions {
  autoHideMs?: number;
  /** Whether the host can open the native TV and exit (default true). */
  canLeave?: boolean;
}

const DIAGNOSTICS_KEY = 'diagnostics';

function itemKey(item: SelectorItem): string {
  return item.kind === 'input' ? item.id : DIAGNOSTICS_KEY;
}

export class OsdModel {
  private readonly host: OsdHost;
  private readonly autoHideMs: number;
  private readonly canLeave: boolean;
  private readonly dialogOptions: readonly DialogOption[];
  private readonly listeners = new Set<() => void>();
  private source: ControllerState | null = null;
  private view: OsdView = 'status';
  private items: readonly SelectorItem[] = [{ kind: 'diagnostics' }];
  private focusKey: string = DIAGNOSTICS_KEY;
  private dialogOpen = false;
  private dialogFocus: DialogOption = 'continue';
  private diagnosticsPinned = false;
  private errorNotice: PlatformError | null = null;
  private suspended = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(host: OsdHost, options: OsdOptions = {}) {
    this.host = host;
    this.autoHideMs = options.autoHideMs ?? 5000;
    this.canLeave = options.canLeave ?? true;
    this.dialogOptions = this.canLeave ? DIALOG_OPTIONS : STAY_OPTIONS;
  }

  snapshot(): OsdSnapshot {
    const index = this.items.findIndex((item) => itemKey(item) === this.focusKey);
    return {
      view: this.view,
      items: this.items,
      focus: Math.max(index, 0),
      dialogOpen: this.dialogOpen,
      dialogFocus: this.dialogFocus,
      dialogOptions: this.dialogOptions,
      canLeave: this.canLeave,
      diagnosticsPinned: this.diagnosticsPinned,
      errorNotice: this.errorNotice,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** True while the OSD must not hide itself. */
  isSticky(): boolean {
    const phase = this.source?.phase ?? 'starting';
    const busy = phase === 'starting' || phase === 'switching' || phase === 'idle' || phase === 'error';
    return busy || this.errorNotice !== null || this.dialogOpen;
  }

  setControllerState(state: ControllerState): void {
    const wasSticky = this.isSticky();
    this.source = state;
    const inputs = [...state.inputs].sort((a, b) => a.port - b.port);
    this.items = [
      ...inputs.map((input): SelectorItem => ({ kind: 'input', id: input.id })),
      { kind: 'diagnostics' },
    ];
    // Only a change of stickiness re-arms: periodic signal updates must not postpone hiding.
    if (wasSticky !== this.isSticky()) this.rearm();
    this.changed();
  }

  notify(notice: ControllerNotice): void {
    switch (notice.kind) {
      case 'switch-started':
        if (this.view === 'hidden') this.view = 'status';
        break;
      case 'switched':
        this.errorNotice = null;
        if (this.view === 'hidden') this.view = 'status';
        break;
      case 'switch-failed':
        this.openSelector(notice.target, false);
        break;
      case 'no-input':
        this.openSelector(null, false);
        break;
      case 'signal': {
        const relevant =
          notice.signal === 'absent' || (notice.signal === 'present' && notice.previous === 'absent');
        if (!relevant) return;
        if (this.view === 'hidden') this.view = 'status';
        break;
      }
      case 'input-mismatch':
        // The status line says which HDMI the TV reports; it hides itself like a signal notice.
        if (this.view === 'hidden') this.view = 'status';
        break;
      case 'error':
        this.errorNotice = notice.error;
        if (this.view === 'hidden') this.view = 'status';
        break;
    }
    this.rearm();
    this.changed();
  }

  handle(action: RemoteAction): void {
    if (this.dialogOpen) this.handleDialog(action);
    else if (this.view === 'selector') this.handleSelector(action);
    else this.handleClosed(action);
    this.rearm();
    this.changed();
  }

  /** The app was hidden: drop transient UI and stop the timer. */
  suspend(): void {
    this.suspended = true;
    this.clearTimer();
    this.dialogOpen = false;
    this.view = 'hidden';
    this.changed();
  }

  resume(): void {
    this.suspended = false;
    this.rearm();
    this.changed();
  }

  dispose(): void {
    this.clearTimer();
    this.listeners.clear();
  }

  private handleClosed(action: RemoteAction): void {
    switch (action) {
      case 'ok':
        this.openSelector(null, true);
        break;
      case 'back':
        if (this.view === 'hidden') {
          this.dialogOpen = true;
          this.dialogFocus = 'continue';
        } else {
          this.hide();
        }
        break;
      case 'up':
      case 'down':
        // With the OSD hidden or showing only the status line, arrows do nothing.
        break;
    }
  }

  private handleSelector(action: RemoteAction): void {
    switch (action) {
      case 'up':
      case 'down': {
        const current = this.snapshot().focus;
        const next = Math.min(Math.max(current + (action === 'up' ? -1 : 1), 0), this.items.length - 1);
        const item = this.items[next];
        if (item !== undefined) this.focusKey = itemKey(item);
        break;
      }
      case 'ok': {
        const item = this.items[this.snapshot().focus];
        if (item === undefined) break;
        if (item.kind === 'diagnostics') {
          this.diagnosticsPinned = !this.diagnosticsPinned;
        } else {
          this.errorNotice = null;
          this.view = 'status';
          this.host.selectInput(item.id);
        }
        break;
      }
      case 'back':
        this.hide();
        break;
    }
  }

  private handleDialog(action: RemoteAction): void {
    const options = this.dialogOptions;
    const index = options.indexOf(this.dialogFocus);
    switch (action) {
      case 'up':
      case 'down': {
        const next = Math.min(Math.max(index + (action === 'up' ? -1 : 1), 0), options.length - 1);
        this.dialogFocus = options[next] ?? 'continue';
        break;
      }
      case 'back':
        this.dialogOpen = false;
        break;
      case 'ok':
        this.dialogOpen = false;
        if (this.dialogFocus === 'native') {
          this.view = 'hidden';
          this.host.openNativeViewer();
        } else if (this.dialogFocus === 'exit') {
          this.host.exit();
        }
        break;
    }
  }

  /**
   * Focus goes to `preferred`, else the input being changed to (or that failed: the latest
   * intent), else the current input, else the first connected one.
   */
  private openSelector(preferred: SourceId | null, refresh: boolean): void {
    this.view = 'selector';
    const state = this.source;
    const connected = state?.inputs.find((input) => input.connected)?.id ?? null;
    const candidates = [preferred, state?.target ?? null, state?.current ?? null, connected];
    const focus = candidates.find((id) => id !== null && this.items.some((item) => itemKey(item) === id));
    const first = this.items[0];
    this.focusKey = focus ?? (first === undefined ? DIAGNOSTICS_KEY : itemKey(first));
    if (refresh) this.host.refreshInputs();
  }

  private hide(): void {
    this.view = 'hidden';
    this.errorNotice = null;
  }

  private rearm(): void {
    this.clearTimer();
    if (this.suspended || this.view === 'hidden' || this.isSticky()) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.isSticky()) return;
      this.view = 'hidden';
      this.changed();
    }, this.autoHideMs);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}
