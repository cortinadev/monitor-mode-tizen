/**
 * Local persistence. P0 stores only the last input used (no aliases or order: those are P1).
 * Storage may be missing, full or hold anything: every read and write is tolerant.
 */
import type { SourceId } from '../platform/contracts';
import { parseSourceId } from '../platform/normalize';

export const SETTINGS_KEY = 'monitor-mode.settings';
const SETTINGS_VERSION = 1;

/** The subset of Web Storage used here, so tests can pass a fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage, or null when the runtime refuses access to it. */
export function browserStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class Settings {
  private readonly store: KeyValueStore | null;
  private readonly warn: (message: string) => void;

  constructor(store: KeyValueStore | null, warn: (message: string) => void = () => undefined) {
    this.store = store;
    this.warn = warn;
  }

  /** Last input saved, or null when there is none or it cannot be read. Never throws. */
  loadLastInput(): SourceId | null {
    if (this.store === null) {
      this.warn('Almacenamiento local no disponible: no se recuerda la última entrada');
      return null;
    }
    let raw: string | null;
    try {
      raw = this.store.getItem(SETTINGS_KEY);
    } catch (error) {
      this.warn(`No se pudo leer el almacenamiento local: ${String(error)}`);
      return null;
    }
    if (raw === null) return null;
    try {
      const data = JSON.parse(raw) as unknown;
      if (typeof data === 'object' && data !== null) {
        const record = data as Record<string, unknown>;
        const lastInput = parseSourceId(record['lastInput']);
        if (record['version'] === SETTINGS_VERSION && lastInput !== null) return lastInput;
      }
    } catch {
      // Falls through to the warning below.
    }
    this.warn('Ajustes guardados no válidos: se ignoran');
    return null;
  }

  /** Saves the last input; returns false (and warns) when storage refuses it. Never throws. */
  saveLastInput(id: SourceId): boolean {
    if (this.store === null) return false;
    try {
      this.store.setItem(SETTINGS_KEY, JSON.stringify({ version: SETTINGS_VERSION, lastInput: id }));
      return true;
    } catch (error) {
      this.warn(`No se pudo guardar la última entrada: ${String(error)}`);
      return false;
    }
  }
}
