import type { BubobDesktopApi } from '../electron/preload';

declare global {
  interface Window {
    bubob?: BubobDesktopApi;
    nexo?: BubobDesktopApi;
  }
}

export {};
