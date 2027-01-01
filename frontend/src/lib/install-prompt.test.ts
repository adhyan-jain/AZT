import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  INSTALL_DISMISS_MS,
  canMenuInstall,
  getInstallMode,
  isDismissed,
  isIosSafari,
} from "./install-prompt.ts";

const base = {
  isPhone: true,
  isStandalone: false,
  isAdmin: false,
  dismissed: false,
  hasBeforeInstallPrompt: false,
  isIosSafari: false,
  installed: false,
};

describe("isDismissed", () => {
  it("returns false for empty or invalid values", () => {
    const now = 1_700_000_000_000;
    assert.equal(isDismissed(null, now), false);
    assert.equal(isDismissed("", now), false);
    assert.equal(isDismissed("not-a-number", now), false);
    assert.equal(isDismissed("0", now), false);
  });

  it("stays dismissed for 14 days and shows again after", () => {
    const start = 1_700_000_000_000;
    assert.equal(isDismissed(String(start), start + INSTALL_DISMISS_MS - 1), true);
    assert.equal(isDismissed(String(start), start + INSTALL_DISMISS_MS), false);
  });
});

describe("isIosSafari", () => {
  it("matches iPhone Safari", () => {
    const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
    assert.equal(isIosSafari(ua), true);
  });

  it("rejects Chrome and Firefox on iOS", () => {
    const chrome = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/119.0 Mobile/15E148 Safari/604.1";
    const firefox = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/119.0 Mobile/15E148 Safari/604.1";
    assert.equal(isIosSafari(chrome), false);
    assert.equal(isIosSafari(firefox), false);
  });

  it("rejects Android Chrome", () => {
    const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    assert.equal(isIosSafari(ua), false);
  });
});

describe("getInstallMode", () => {
  it("returns android when beforeinstallprompt is available on a phone", () => {
    assert.equal(getInstallMode({ ...base, hasBeforeInstallPrompt: true }), "android");
  });

  it("returns ios on iOS Safari without beforeinstallprompt", () => {
    assert.equal(getInstallMode({ ...base, isIosSafari: true }), "ios");
  });

  it("prefers android if both flags are true", () => {
    assert.equal(getInstallMode({ ...base, hasBeforeInstallPrompt: true, isIosSafari: true }), "android");
  });

  it("returns none for other phone browsers with no event", () => {
    assert.equal(getInstallMode(base), "none");
  });

  it("returns none on desktop, standalone, admin, dismissed, or installed", () => {
    const ready = { ...base, hasBeforeInstallPrompt: true };
    assert.equal(getInstallMode({ ...ready, isPhone: false }), "none");
    assert.equal(getInstallMode({ ...ready, isStandalone: true }), "none");
    assert.equal(getInstallMode({ ...ready, isAdmin: true }), "none");
    assert.equal(getInstallMode({ ...ready, dismissed: true }), "none");
    assert.equal(getInstallMode({ ...ready, installed: true }), "none");
  });
});

describe("canMenuInstall", () => {
  it("is true when installable and not standalone/admin/installed", () => {
    assert.equal(canMenuInstall({ isStandalone: false, isAdmin: false, hasBeforeInstallPrompt: true, isIosSafari: false, installed: false }), true);
    assert.equal(canMenuInstall({ isStandalone: false, isAdmin: false, hasBeforeInstallPrompt: false, isIosSafari: true, installed: false }), true);
  });

  it("is false when standalone, admin, installed, or unsupported", () => {
    assert.equal(canMenuInstall({ isStandalone: true, isAdmin: false, hasBeforeInstallPrompt: true, isIosSafari: false, installed: false }), false);
    assert.equal(canMenuInstall({ isStandalone: false, isAdmin: true, hasBeforeInstallPrompt: true, isIosSafari: false, installed: false }), false);
    assert.equal(canMenuInstall({ isStandalone: false, isAdmin: false, hasBeforeInstallPrompt: true, isIosSafari: false, installed: true }), false);
    assert.equal(canMenuInstall({ isStandalone: false, isAdmin: false, hasBeforeInstallPrompt: false, isIosSafari: false, installed: false }), false);
  });
});
