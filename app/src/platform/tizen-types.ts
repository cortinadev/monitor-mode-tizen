/**
 * Minimal hand-written types for the parts of the Tizen and Samsung web APIs that
 * tizen-adapter.ts uses. Not the official definitions: every member is optional where the
 * platform may lack it, so the adapter has to check before calling.
 * Signatures follow docs/api-research.md, section 2.
 */

/** WebAPIException / WebAPIError as delivered to error callbacks or thrown synchronously. */
export interface TizenError {
  readonly name?: string;
  readonly message?: string;
}

export type TizenErrorCallback = (error: TizenError) => void;

/** `SystemInfoVideoSourceInfo`. `signal` is null when unknown (always null from systeminfo). */
export interface TizenVideoSource {
  readonly type: string;
  readonly number: number;
  readonly signal?: boolean | null;
}

/** `SystemInfoVideoSource`, the `VIDEOSOURCE` property. */
export interface TizenVideoSourceSet {
  readonly connected?: readonly TizenVideoSource[];
  readonly disconnected?: readonly TizenVideoSource[];
}

export interface TizenVideoResolution {
  readonly width: number;
  readonly height: number;
  /** Documented as Hz; some TVs report hundredths of Hz (ADR 0002). */
  readonly frequency: number;
  readonly aspectRatio?: string;
}

export type TizenWindowRect = readonly string[];

export interface TizenTvWindow {
  setSource(
    source: TizenVideoSource,
    onSuccess: (source: TizenVideoSource, type: string) => void,
    onError: TizenErrorCallback,
    type: 'MAIN',
  ): void;
  getSource(type: 'MAIN'): TizenVideoSource | null;
  show(
    onSuccess: (rect: TizenWindowRect, type: string) => void,
    onError: TizenErrorCallback,
    rectangle: readonly string[],
    type: 'MAIN',
    zPosition: 'BEHIND',
  ): void;
  getRect(
    onSuccess: (rect: TizenWindowRect, type: string) => void,
    onError: TizenErrorCallback,
    unit: 'px',
    type: 'MAIN',
  ): void;
  getVideoResolution(type: 'MAIN'): TizenVideoResolution | null;
  addVideoResolutionChangeListener(
    callback: (resolution: TizenVideoResolution, type: string) => void,
    type: 'MAIN',
  ): number;
  removeVideoResolutionChangeListener(listenerId: number): void;
}

export interface TizenSystemInfo {
  getPropertyValue(
    property: 'VIDEOSOURCE',
    onSuccess: (value: TizenVideoSourceSet) => void,
    onError: TizenErrorCallback,
  ): void;
  getCapability(key: string): unknown;
}

export interface TizenApplicationManager {
  launch(id: string, onSuccess: () => void, onError: TizenErrorCallback): void;
  getCurrentApplication(): { exit(): void };
}

export interface TizenGlobal {
  readonly tvwindow?: TizenTvWindow;
  readonly systeminfo?: TizenSystemInfo;
  readonly application?: TizenApplicationManager;
}

/** Samsung Product API, available after `$WEBAPIS/webapis/webapis.js` is loaded. */
export interface WebApisGlobal {
  readonly productinfo?: {
    getModel?(): string;
    getRealModel?(): string;
    getFirmware?(): string;
  };
  readonly appcommon?: {
    readonly AppCommonScreenSaverState?: { readonly SCREEN_SAVER_OFF?: number };
    setScreenSaver?(state: number, onSuccess: () => void, onError: TizenErrorCallback): void;
  };
}
