/**
 * Boundary between app logic and the TV. Owned by the orchestrator: see AGENTS.md.
 * Only tizen-adapter.ts may touch the `tizen` and `webapis` globals.
 */

export type SourceId = `HDMI:${number}`;

/** `unknown` means the platform did not report it. Never treat it as `absent`. */
export type SignalState = 'present' | 'absent' | 'unknown';

export interface InputSource {
  id: SourceId;
  port: number;
  connected: boolean;
}

export interface VideoInfo {
  width: number;
  height: number;
  /** Signal frequency normalised to Hz. Not evidence of the panel refresh rate. */
  reportedHz: number;
  /** Value as returned by the platform: some TVs report hundredths of Hz (ADR 0002). */
  rawFrequency: number;
}

/** Rectangles as the platform writes them, e.g. `["0px", "0px", "1920px", "1080px"]`. */
export interface WindowRect {
  /** Rectangle passed to the last successful `show()`, or null before the first one. */
  requested: readonly string[] | null;
  /** Rectangle the platform reports for the video window. */
  effective: readonly string[];
}

/** Fields are null when the platform does not expose them. */
export interface DeviceInfo {
  tizenVersion: string | null;
  chromiumVersion: string | null;
  model: string | null;
  firmware: string | null;
}

export type PlatformErrorCode =
  | 'permission-denied'
  | 'not-supported'
  | 'timeout'
  | 'invalid-source'
  | 'unknown';

export class PlatformError extends Error {
  readonly code: PlatformErrorCode;
  /** Platform operation that failed, e.g. `tvwindow.setSource`. */
  readonly operation: string;
  /** Original platform error name, kept for diagnostics. */
  readonly nativeName: string | null;

  constructor(
    code: PlatformErrorCode,
    operation: string,
    message: string,
    nativeName: string | null = null,
  ) {
    super(message);
    this.name = 'PlatformError';
    this.code = code;
    this.operation = operation;
    this.nativeName = nativeName;
  }
}

/** All async methods reject with PlatformError. */
export interface MonitorPlatform {
  readonly kind: 'tizen' | 'mock';
  listInputs(): Promise<InputSource[]>;
  showVideo(): Promise<void>;
  selectInput(id: SourceId): Promise<void>;
  getActiveInput(): Promise<SourceId | null>;
  getSignal(): Promise<SignalState>;
  getVideoInfo(): Promise<VideoInfo | null>;
  getDeviceInfo(): Promise<DeviceInfo>;
  /** Effective video rectangle, to check that the picture really fills the screen. */
  getWindowRect(): Promise<WindowRect>;
  /** Keeps the TV screensaver from covering the HDMI picture while the app is in use. */
  disableScreenSaver(): Promise<void>;
  /** Returns an unsubscribe function. Throws PlatformError synchronously on failure. */
  onVideoChange(cb: () => void): () => void;
  /** Hands the screen to the native TV viewer, selecting `id` first when given. */
  openNativeViewer(id?: SourceId): Promise<void>;
  /** Closes the app. Throws PlatformError synchronously on failure. */
  exit(): void;
  dispose(): void;
}

/** Construction options shared by both adapters. */
export interface PlatformOptions {
  /**
   * Non-fatal platform findings (an optional API missing, a fallback taken) that do not fit a
   * return value but explain what the TV did. Shown in the diagnostics event log.
   */
  report?: (message: string) => void;
}
