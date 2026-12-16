"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  Download,
  Zap,
  Maximize,
  Bell,
  Share,
  SquarePlus,
  MoreVertical,
  Check,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/Brand";
import {
  BeforeInstallPromptEvent,
  Platform,
  detectPlatform,
  installStore,
  isStandalone,
  readInstalledFlag,
} from "@/lib/install";

const SNOOZE_KEY = "cn251_install_snoozed";

function useInstallState() {
  return useSyncExternalStore(
    installStore.subscribe,
    installStore.get,
    installStore.get
  );
}

/**
 * Shown to every visitor on entry until the app is installed.
 * Once installed (or opened as the installed app) it never appears again.
 */
export default function InstallPrompt() {
  const pathname = usePathname();
  const { installed, open } = useInstallState();
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [showGuide, setShowGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  // Never interrupt a live lesson.
  const suppressed = pathname?.startsWith("/room/");
  const appLabel = pathname?.startsWith("/admin")
    ? "CNS251 Admin"
    : pathname?.startsWith("/teacher")
      ? "CNS251 Macalin"
      : "CNS251";

  useEffect(() => {
    if (isStandalone()) {
      installStore.markInstalled();
      return;
    }
    installStore.set({ installed: readInstalledFlag(pathname) });
  }, [pathname]);

  useEffect(() => {
    setPlatform(detectPlatform());

    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      } else {
        // Dev bundles aren't content-hashed; a caching worker would serve stale code.
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => regs.forEach((r) => r.unregister()))
          .catch(() => {});
      }
    }

    if (isStandalone()) {
      installStore.markInstalled();
      return;
    }

    const flagged = readInstalledFlag();
    installStore.set({ installed: flagged });

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      // The browser only offers this when the app is NOT installed,
      // so a stale "installed" flag (e.g. after uninstalling) is cleared.
      installStore.markNotInstalled();
      installStore.setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      installStore.markInstalled();
      setJustInstalled(true);
      setTimeout(() => setJustInstalled(false), 4000);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    let snoozed = false;
    try {
      snoozed = sessionStorage.getItem(SNOOZE_KEY) === "1";
    } catch {}

    const t = setTimeout(() => {
      if (!installStore.get().installed && !snoozed) installStore.open();
    }, 1400);

    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Lock page scroll while the sheet is open.
  useEffect(() => {
    if (!open || installed || suppressed) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, installed, suppressed]);

  const snooze = () => {
    try {
      sessionStorage.setItem(SNOOZE_KEY, "1");
    } catch {}
    setShowGuide(false);
    installStore.close();
  };

  const install = async () => {
    const deferred = installStore.getDeferred();
    if (!deferred) {
      setShowGuide(true);
      return;
    }
    setBusy(true);
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === "accepted") {
        installStore.markInstalled();
        setJustInstalled(true);
        setTimeout(() => setJustInstalled(false), 4000);
      }
    } catch {
      setShowGuide(true);
    } finally {
      installStore.setDeferred(null);
      setBusy(false);
    }
  };

  if (justInstalled) {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] md:bottom-6 flex justify-center px-4">
        <div className="animate-fade-up flex items-center gap-3 rounded-xl border border-line-strong bg-surface-2 px-4 py-3 text-sm text-ink shadow-[0_12px_40px_-12px_rgb(0_0_0/0.8)]">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ok/15 text-ok">
            <Check className="h-3.5 w-3.5" />
          </span>
          App-ka waa lagu rakibay. Ka fur shaashaddaada hore.
        </div>
      </div>
    );
  }

  if (installed || suppressed || !open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-title"
    >
      <button
        aria-label="Xir"
        onClick={snooze}
        className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-[2px] animate-fade-up"
      />

      <div className="animate-sheet-up relative w-full max-w-[420px] overflow-hidden rounded-t-[20px] border border-line-strong bg-surface sm:rounded-[20px] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]">
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line-strong sm:hidden" />

        <button
          onClick={snooze}
          aria-label="Xir"
          className="icon-btn absolute right-3 top-3"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 sm:pt-7">
          {!showGuide ? (
            <>
              <div className="flex items-center gap-4">
                <BrandMark size={56} className="rounded-[14px] shadow-[0_8px_24px_-8px_rgb(0_0_0/0.9)]" />
                <div>
                  <p className="eyebrow mb-1">App-ka rasmiga ah</p>
                  <h2 id="install-title" className="text-xl font-semibold tracking-tight text-ink">
                    Soo dagso {appLabel}
                  </h2>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-ink-2">
                Ku hay app-ka shaashaddaada hore oo ku biir casharada hal taabasho —
                adigoon browser furin ama link raadin.
              </p>

              <ul className="mt-5 divide-y divide-line rounded-xl border border-line bg-canvas/60">
                <Benefit icon={<Zap className="h-4 w-4" />} title="Furitaan degdeg ah" text="Si toos ah uga fur shaashadda hore." />
                <Benefit icon={<Maximize className="h-4 w-4" />} title="Shaashad buuxda" text="Casharka oo aan lahayn baararka browser-ka." />
                <Benefit icon={<Bell className="h-4 w-4" />} title="Had iyo jeer diyaar" text="Casharada live-ka ah ayaa kuu muuqda isla markiiba." />
              </ul>

              <button
                onClick={install}
                disabled={busy}
                className="btn btn-primary mt-6 w-full py-3 text-[15px]"
              >
                <Download className="h-4 w-4" />
                {busy ? "Waa la rakibayaa…" : "Soo Dagso App-ka"}
              </button>
              <button onClick={snooze} className="btn btn-ghost mt-2 w-full">
                Hadda maya
              </button>

              <p className="mt-3 text-center text-[11px] text-ink-3">
                Bilaash · Meel yar ayuu qaataa · Taleefan iyo kombiyuutar
              </p>
            </>
          ) : (
            <Guide platform={platform} appLabel={appLabel} onBack={() => setShowGuide(false)} onDone={snooze} />
          )}
        </div>
      </div>
    </div>
  );
}

function Benefit({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface-2 text-ink-2">
        {icon}
      </span>
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-xs text-ink-3">{text}</p>
      </div>
    </li>
  );
}

function Guide({
  platform,
  appLabel,
  onBack,
  onDone,
}: {
  platform: Platform;
  appLabel: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const steps =
    platform === "ios"
      ? [
          { icon: <Share className="h-4 w-4" />, text: <>Riix badhanka <b className="text-ink">Share</b> ee hoose ee Safari.</> },
          { icon: <SquarePlus className="h-4 w-4" />, text: <>Dooro <b className="text-ink">Add to Home Screen</b>.</> },
          { icon: <Check className="h-4 w-4" />, text: <>Riix <b className="text-ink">Add</b> — app-ku wuxuu ka muuqan doonaa shaashaddaada.</> },
        ]
      : platform === "android"
        ? [
            { icon: <MoreVertical className="h-4 w-4" />, text: <>Fur menu-ga browser-ka <b className="text-ink">⋮</b> (dhinaca sare).</> },
            { icon: <Download className="h-4 w-4" />, text: <>Dooro <b className="text-ink">Install app</b> ama <b className="text-ink">Add to Home screen</b>.</> },
            { icon: <Check className="h-4 w-4" />, text: <>Xaqiiji <b className="text-ink">Install</b>.</> },
          ]
        : [
            { icon: <Download className="h-4 w-4" />, text: <>Riix astaanta <b className="text-ink">Install</b> ee ku taal address bar-ka (Chrome / Edge).</> },
            { icon: <MoreVertical className="h-4 w-4" />, text: <>Ama fur menu-ga <b className="text-ink">⋮</b> → <b className="text-ink">Install {appLabel}</b>.</> },
            { icon: <Check className="h-4 w-4" />, text: <>Xaqiiji — app-ku wuxuu ka furmi doonaa daaqad gaar ah.</> },
          ];

  return (
    <>
      <p className="eyebrow mb-1">
        {platform === "ios" ? "iPhone / iPad" : platform === "android" ? "Android" : "Kombiyuutar"}
      </p>
      <h2 id="install-title" className="text-xl font-semibold tracking-tight text-ink">
        Sida loo rakibo
      </h2>
      <p className="mt-2 text-sm text-ink-2">
        Saddex tallaabo oo kaliya. Hal mar ayaad samaynaysaa.
      </p>

      <ol className="mt-5 space-y-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-3 rounded-xl border border-line bg-canvas/60 px-4 py-3">
            <span className="font-mono text-xs text-ink-3 mt-1 w-3">{i + 1}</span>
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface-2 text-ink-2">
              {s.icon}
            </span>
            <p className="pt-1 text-sm text-ink-2">{s.text}</p>
          </li>
        ))}
      </ol>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <button onClick={onBack} className="btn btn-secondary">
          Dib u noqo
        </button>
        <button onClick={onDone} className="btn btn-primary">
          Fahmay
        </button>
      </div>
    </>
  );
}

/** Compact header button — visible only while the app is not installed. */
export function InstallButton() {
  const { installed } = useInstallState();
  if (installed) return null;
  return (
    <button onClick={installStore.open} className="btn btn-secondary btn-sm">
      <Download className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Soo Dagso App-ka</span>
      <span className="sm:hidden">Dagso</span>
    </button>
  );
}
