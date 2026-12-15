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
  /** Frequency reported for the signal. Not evidence of the panel refresh rate. */
  reportedHz: number;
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
  /** Returns an unsubscribe function. */
  onVideoChange(cb: () => void): () => void;
  /** Hands the screen to the native TV viewer. */
  openNativeViewer(): Promise<void>;
  /** Closes the app. */
  exit(): void;
  dispose(): void;
}
