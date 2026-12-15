declare const tt:
  | {
      getSystemInfoSync?: () => {
        safeArea?: { top: number; bottom: number; left: number; right: number };
        statusBarHeight?: number;
        windowWidth?: number;
        windowHeight?: number;
      };
      getMenuButtonBoundingClientRect?: () => { top: number; height: number; bottom: number };
      vibrateShort?: (opts?: { type?: 'light' | 'medium' | 'heavy' }) => void;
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

export class DouyinPlatform {
  public static isDouyin(): boolean {
    return typeof tt !== 'undefined' && tt !== null;
  }

  public static getSafeTopDesignOffset(): number {
    if (!this.isDouyin() || !tt?.getSystemInfoSync) {
      return 18;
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

  public static vibrateShort(type: 'light' | 'medium' | 'heavy' = 'light'): void {
    try {
      if (this.isDouyin() && tt?.vibrateShort) {
        tt.vibrateShort({ type });
      }
    } catch {
      // Ignore on unsupported runtimes
    }
  }

  public static getStorage<T>(key: string, fallback: T): T {
    if(memoryStorage.has(key))return memoryStorage.get(key) as T;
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
