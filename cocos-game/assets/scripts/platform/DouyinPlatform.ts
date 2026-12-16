declare const tt:
  | {
      getSystemInfoSync?: () => {
        safeArea?: { top: number; bottom: number; left: number; right: number; height?: number };
        statusBarHeight?: number;
        windowWidth?: number;
        windowHeight?: number;
      };
      getMenuButtonBoundingClientRect?: () => { top: number; height: number; bottom: number };
      vibrateShort?: (opts?: { type?: 'light' | 'medium' | 'heavy' }) => void;
      onHide?: (cb: () => void) => void;
      offHide?: (cb: () => void) => void;
      onShow?: (cb: () => void) => void;
      offShow?: (cb: () => void) => void;
      getStorageSync?: (key: string) => unknown;
      setStorageSync?: (key: string, value: unknown) => void;
      getGameRecorderManager?: () => {
        start: (opts: { duration: number }) => void;
        stop: () => void;
        onStop: (cb: (res: { videoPath: string }) => void) => void;
      };
      shareAppMessage?: (opts: Record<string, unknown>) => void;
    }
  | undefined;

const memoryStorage = new Map<string, unknown>();
const VIBRATE_STORAGE_KEY = 'forest-vibrate';

function getQueryParamNumber(key: string): number | null {
  try {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    const raw = new URLSearchParams(window.location.search).get(key);
    if (raw === null || raw === '') return null;
    const val = Number(raw);
    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

export class DouyinPlatform {
  public static isDouyin(): boolean {
    return typeof tt !== 'undefined' && tt !== null;
  }

  public static getSafeTopDesignOffset(): number {
    if (!this.isDouyin() || !tt?.getSystemInfoSync) {
      const mocked = getQueryParamNumber('mockSafeTop');
      return mocked !== null ? Math.min(130, Math.max(18, Math.round(mocked))) : 18;
    }
    try {
      const info = tt.getSystemInfoSync();
      const winH = info.windowHeight || 1280;
      const topPx = info.safeArea?.top ?? info.statusBarHeight ?? 24;
      const menuRect = tt.getMenuButtonBoundingClientRect?.();
      const bottomPx = menuRect ? Math.max(topPx, menuRect.bottom + 4) : topPx + 32;
      return Math.min(130, Math.max(18, Math.round((bottomPx / winH) * 1280 * 0.45)));
    } catch {
      return 28;
    }
  }

  public static getSafeBottomDesignOffset(designHeight = 1280): number {
    if (!this.isDouyin() || !tt?.getSystemInfoSync) {
      const mocked = getQueryParamNumber('mockSafeBottom');
      return mocked !== null ? Math.min(56, Math.max(0, Math.round(mocked))) : 0;
    }
    try {
      const info = tt.getSystemInfoSync();
      const winH = info.windowHeight || designHeight;
      const safeBottom = info.safeArea?.bottom ?? winH;
      const insetPx = Math.max(0, winH - safeBottom);
      return Math.min(56, Math.max(0, Math.round((insetPx / winH) * designHeight)));
    } catch {
      return 0;
    }
  }

  public static isVibrationEnabled(): boolean {
    return this.getStorage<boolean>(VIBRATE_STORAGE_KEY, true) !== false;
  }

  public static setVibrationEnabled(enabled: boolean): void {
    this.setStorage(VIBRATE_STORAGE_KEY, Boolean(enabled));
  }

  public static vibrateShort(type: 'light' | 'medium' | 'heavy' = 'light'): void {
    if (!this.isVibrationEnabled()) return;
    try {
      if (this.isDouyin() && tt?.vibrateShort) {
        tt.vibrateShort({ type });
      }
    } catch {
      // Ignore on unsupported runtimes
    }
  }

  public static registerLifecycle(onHide: () => void, onShow: () => void): () => void {
    const cleanups: Array<() => void> = [];
    if (this.isDouyin() && tt) {
      try {
        tt.onHide?.(onHide);
        tt.onShow?.(onShow);
        cleanups.push(() => {
          tt?.offHide?.(onHide);
          tt?.offShow?.(onShow);
        });
      } catch {
        // Ignore on partial runtimes
      }
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      const onVis = () => {
        if (document.hidden) onHide();
        else onShow();
      };
      document.addEventListener('visibilitychange', onVis);
      cleanups.push(() => document.removeEventListener('visibilitychange', onVis));
    }
    return () => {
      for (const fn of cleanups) fn();
    };
  }

  public static getStorage<T>(key: string, fallback: T): T {
    if (memoryStorage.has(key)) return memoryStorage.get(key) as T;
    try {
      if (this.isDouyin() && tt?.getStorageSync) {
        const val = tt.getStorageSync(key);
        if (val !== '' && val !== undefined && val !== null) {
          return val as T;
        }
      } else if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          return JSON.parse(raw) as T;
        }
      } else if (memoryStorage.has(key)) {
        return memoryStorage.get(key) as T;
      }
    } catch {
      // Ignore storage read errors
    }
    return fallback;
  }

  public static setStorage(key: string, value: unknown): void {
    memoryStorage.delete(key);
    try {
      if (this.isDouyin() && tt?.setStorageSync) {
        tt.setStorageSync(key, value);
      } else if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, JSON.stringify(value));
      } else {
        memoryStorage.set(key, value);
      }
    } catch {
      memoryStorage.set(key, value);
    }
  }
}

export const DouyinPlatformAdapter = DouyinPlatform;
