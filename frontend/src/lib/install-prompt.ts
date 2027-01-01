export const INSTALL_DISMISS_KEY = "azt_install_dismissed_at";
export const INSTALL_DISMISS_MS = 14 * 24 * 60 * 60 * 1000;
export const INSTALL_CARD_DELAY_MS = 4000;

export type InstallMode = "android" | "ios" | "none";

export function isDismissed(dismissedAtRaw: string | null, now: number): boolean {
  if (!dismissedAtRaw) return false;
  const dismissedAt = Number(dismissedAtRaw);
  if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
  return now - dismissedAt < INSTALL_DISMISS_MS;
}

export function isIosSafari(userAgent: string): boolean {
  if (!userAgent) return false;
  const isIosDevice = /iPhone|iPad|iPod/i.test(userAgent);
  const isSafari = /Safari/i.test(userAgent);
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|YaBrowser|GSA/i.test(userAgent);
  return isIosDevice && isSafari && !isOtherBrowser;
}

export function getInstallMode(input: {
  isPhone: boolean;
  isStandalone: boolean;
  isAdmin: boolean;
  dismissed: boolean;
  hasBeforeInstallPrompt: boolean;
  isIosSafari: boolean;
  installed: boolean;
}): InstallMode {
  if (input.isStandalone || input.isAdmin || input.installed || input.dismissed || !input.isPhone) {
    return "none";
  }
  if (input.hasBeforeInstallPrompt) return "android";
  if (input.isIosSafari) return "ios";
  return "none";
}

export function canMenuInstall(input: {
  isStandalone: boolean;
  isAdmin: boolean;
  hasBeforeInstallPrompt: boolean;
  isIosSafari: boolean;
  installed: boolean;
}): boolean {
  if (input.isStandalone || input.isAdmin || input.installed) return false;
  return input.hasBeforeInstallPrompt || input.isIosSafari;
}
