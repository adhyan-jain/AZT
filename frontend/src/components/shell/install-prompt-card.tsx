"use client";

import { Download, Share, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  INSTALL_CARD_DELAY_MS,
  INSTALL_DISMISS_KEY,
  canMenuInstall,
  getInstallMode,
  isDismissed,
  isIosSafari,
  type InstallMode,
} from "@/lib/install-prompt";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallContextValue = {
  canInstallInMenu: boolean;
  hasBeforeInstallPrompt: boolean;
  isIos: boolean;
  promptInstall: () => Promise<void>;
};

const InstallPromptContext = createContext<InstallContextValue>({
  canInstallInMenu: false,
  hasBeforeInstallPrompt: false,
  isIos: false,
  promptInstall: async () => {},
});

export function useInstallPrompt() {
  return useContext(InstallPromptContext);
}

function readDismissed(): boolean {
  try {
    return isDismissed(window.localStorage.getItem(INSTALL_DISMISS_KEY), Date.now());
  } catch {
    return false;
  }
}

function writeDismissed() {
  try {
    window.localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
  } catch {
    // Private browsing or blocked storage.
  }
}

function checkStandalone(): boolean {
  const displayMode = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return displayMode || iosStandalone;
}

export function InstallPromptProvider({ children, name }: { children: ReactNode; name: string }) {
  const path = usePathname();
  const isAdmin = path === "/admin" || path.startsWith("/admin/");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [isPhone, setIsPhone] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [ios, setIos] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const phoneQuery = window.matchMedia("(pointer: coarse) and (max-width: 900px)");
    const updatePhone = () => setIsPhone(phoneQuery.matches);
    const updateStandalone = () => setIsStandalone(checkStandalone());

    updatePhone();
    updateStandalone();
    const readDevice = () => {
      setIos(isIosSafari(window.navigator.userAgent));
      setDismissed(readDismissed());
    };
    readDevice();

    phoneQuery.addEventListener("change", updatePhone);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    const timer = window.setTimeout(() => setReady(true), INSTALL_CARD_DELAY_MS);

    return () => {
      phoneQuery.removeEventListener("change", updatePhone);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.clearTimeout(timer);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    if (outcome === "accepted") {
      setInstalled(true);
    }
    setDeferred(null);
  }, [deferred]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    writeDismissed();
  }, []);

  const hasBeforeInstallPrompt = deferred !== null;
  const mode: InstallMode = getInstallMode({
    isPhone,
    isStandalone,
    isAdmin,
    dismissed,
    hasBeforeInstallPrompt,
    isIosSafari: ios,
    installed,
  });
  const canInstallInMenu = canMenuInstall({
    isStandalone,
    isAdmin,
    hasBeforeInstallPrompt,
    isIosSafari: ios,
    installed,
  });

  return (
    <InstallPromptContext.Provider value={{ canInstallInMenu, hasBeforeInstallPrompt, isIos: ios, promptInstall }}>
      {children}
      {ready && mode !== "none" && <InstallCard name={name} mode={mode} onInstall={promptInstall} onDismiss={dismiss} />}
    </InstallPromptContext.Provider>
  );
}

function InstallCard({
  name,
  mode,
  onInstall,
  onDismiss,
}: {
  name: string;
  mode: Exclude<InstallMode, "none">;
  onInstall: () => Promise<void>;
  onDismiss: () => void;
}) {
  return (
    <aside
      aria-label={`Download ${name} app`}
      className="public-install-card"
    >
      <div className="public-install-card-body">
        <p className="public-install-card-title">Read {name} in the app</p>
        {mode === "android" ? (
          <button
            type="button"
            onClick={() => void onInstall()}
            className="public-button public-install-card-btn"
          >
            <Download size={18} aria-hidden />
            Download app
          </button>
        ) : (
          <p className="public-install-card-steps">
            1. <Share size={15} aria-hidden className="inline-block align-text-bottom" /> Tap <strong>Share</strong>{" "}
            <span aria-hidden>→</span> 2. Choose <strong>Add to Home Screen</strong>
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Close"
        className="public-icon public-install-card-close"
      >
        <X size={20} aria-hidden />
      </button>
    </aside>
  );
}
