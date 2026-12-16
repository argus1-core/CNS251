"use client";

/**
 * Tiny shared store for the "install the app" flow.
 * The prompt sheet (InstallPrompt) and any header button (InstallButton)
 * read the same state, so once the app is installed every entry point hides.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function getInstalledKey(pathname?: string | null): string {
  const p =
    pathname ??
    (typeof window !== "undefined" ? window.location.pathname : "/");
  if (p.startsWith("/admin")) return "cn251_app_installed_admin";
  if (p.startsWith("/teacher")) return "cn251_app_installed_teacher";
  return "cn251_app_installed_student";
}

type State = {
  installed: boolean;
  canPrompt: boolean;
  open: boolean;
};

let state: State = { installed: true, canPrompt: false, open: false };
let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export const installStore = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  set(patch: Partial<State>) {
    state = { ...state, ...patch };
    emit();
  },
  setDeferred(e: BeforeInstallPromptEvent | null) {
    deferred = e;
    installStore.set({ canPrompt: Boolean(e) });
  },
  getDeferred: () => deferred,
  markInstalled() {
    try {
      localStorage.setItem(getInstalledKey(), "1");
    } catch {}
    deferred = null;
    installStore.set({ installed: true, open: false, canPrompt: false });
  },
  markNotInstalled() {
    try {
      localStorage.removeItem(getInstalledKey());
    } catch {}
    installStore.set({ installed: false });
  },
  open: () => installStore.set({ open: true }),
  close: () => installStore.set({ open: false }),
};

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function readInstalledFlag(pathname?: string | null): boolean {
  try {
    return localStorage.getItem(getInstalledKey(pathname)) === "1";
  } catch {
    return false;
  }
}

export type Platform = "ios" | "android" | "desktop";

export function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  const iPadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || iPadOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}
