/**
 * P0 additions to the platform boundary that contracts.ts does not cover yet.
 *
 * PROPOSAL, pending orchestrator approval (AGENTS.md: contracts.ts changes only with it):
 * move `WindowRect`, `getWindowRect` and `disableScreenSaver` into `MonitorPlatform`.
 * Until then both adapters implement this interface, so the rest of the app depends on it
 * instead of on MonitorPlatform.
 */
import type { MonitorPlatform } from './contracts';

/** Rectangles as the platform writes them, e.g. `["0px", "0px", "1920px", "1080px"]`. */
export interface WindowRect {
  /** Rectangle passed to the last successful `show()`, or null before the first one. */
  requested: readonly string[] | null;
  /** Rectangle reported by `tvwindow.getRect()` for the MAIN window. */
  effective: readonly string[];
}

export interface PrototypePlatform extends MonitorPlatform {
  /** Effective MAIN window rectangle, to check that the video really fills the screen. */
  getWindowRect(): Promise<WindowRect>;
  /**
   * Keeps the TV screensaver from covering the HDMI picture while the app is in use.
   * Rejects with PlatformError (`not-supported` when the API is missing).
   */
  disableScreenSaver(): Promise<void>;
}

/** Construction options shared by both adapters. */
export interface PlatformOptions {
  /**
   * Non-fatal platform findings (an optional API missing, a fallback taken) that do not fit a
   * return value but explain what the TV did. Shown in the diagnostics event log.
   */
  report?: (message: string) => void;
}
