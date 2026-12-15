/**
 * Remote control keys to actions, without the DOM.
 *
 * - Only the keys every Samsung remote delivers without registration are used: arrows, Enter and
 *   Return/Back (docs/api-research.md §5). No key is registered and Home, Power and Source are
 *   left to the system.
 * - Actions fire when the key is released, so holding a key never repeats them (Prism, ADR 0002).
 *   A key-up that arrives without its key-down (e.g. the OK that launched the app) is ignored.
 * - If the TV never delivers the key-up, the press is completed after `lostKeyUpMs` without
 *   any key event for it, and the fact is reported so it shows in the diagnostics.
 */

export type RemoteAction = 'ok' | 'up' | 'down' | 'back';

/** The KeyboardEvent fields used here. */
export interface KeyInput {
  readonly keyCode: number;
  readonly key: string;
  readonly repeat?: boolean;
}

/** Samsung remote Return/Back. */
export const KEY_BACK = 10009;

const BY_CODE: ReadonlyMap<number, RemoteAction> = new Map<number, RemoteAction>([
  [13, 'ok'],
  [38, 'up'],
  [40, 'down'],
  [KEY_BACK, 'back'],
  // Desktop browser equivalent for development: Escape acts as Back.
  [27, 'back'],
]);

const BY_KEY: ReadonlyMap<string, RemoteAction> = new Map<string, RemoteAction>([
  ['Enter', 'ok'],
  ['ArrowUp', 'up'],
  ['ArrowDown', 'down'],
  ['Escape', 'back'],
  ['XF86Back', 'back'],
  ['GoBack', 'back'],
]);

/** Tizen identifies remote keys by keyCode (e.g. 10009), so it is checked before `key`. */
export function toRemoteAction(input: KeyInput): RemoteAction | null {
  return BY_CODE.get(input.keyCode) ?? BY_KEY.get(input.key) ?? null;
}

export interface RemoteInputOptions {
  /** Called once per press, on release. */
  onAction: (action: RemoteAction) => void;
  /** Diagnostics: unhandled keys and lost key-ups. */
  report?: (message: string) => void;
  lostKeyUpMs?: number;
}

interface Press {
  timer: ReturnType<typeof setTimeout>;
}

export class RemoteInput {
  private readonly onAction: (action: RemoteAction) => void;
  private readonly report: (message: string) => void;
  private readonly lostKeyUpMs: number;
  private readonly pressed = new Map<RemoteAction, Press>();

  constructor(options: RemoteInputOptions) {
    this.onAction = options.onAction;
    this.report = options.report ?? (() => undefined);
    this.lostKeyUpMs = options.lostKeyUpMs ?? 1500;
  }

  /** Returns true when the key is handled, so the caller can preventDefault(). */
  keyDown(input: KeyInput): boolean {
    const action = toRemoteAction(input);
    if (action === null) {
      if (input.repeat !== true) {
        this.report(`Tecla no gestionada: keyCode ${String(input.keyCode)}, key "${input.key}"`);
      }
      return false;
    }
    const press = this.pressed.get(action);
    if (press !== undefined) {
      // Auto-repeat while held: only push the lost key-up fallback further away.
      clearTimeout(press.timer);
      press.timer = this.armFallback(action);
      return true;
    }
    if (input.repeat === true) return true; // Held since before the app saw the key-down.
    this.pressed.set(action, { timer: this.armFallback(action) });
    return true;
  }

  keyUp(input: KeyInput): boolean {
    const action = toRemoteAction(input);
    if (action === null) return false;
    const press = this.pressed.get(action);
    if (press === undefined) return true;
    clearTimeout(press.timer);
    this.pressed.delete(action);
    this.onAction(action);
    return true;
  }

  /** Forgets pressed keys, e.g. when the app is hidden and their key-ups may never come. */
  reset(): void {
    for (const press of this.pressed.values()) clearTimeout(press.timer);
    this.pressed.clear();
  }

  private armFallback(action: RemoteAction): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      this.pressed.delete(action);
      this.report(`No llegó keyup de "${action}" en ${String(this.lostKeyUpMs)} ms: se activa igualmente`);
      this.onAction(action);
    }, this.lostKeyUpMs);
  }
}
