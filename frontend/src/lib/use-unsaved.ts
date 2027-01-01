import { useEffect, useRef } from "react";

const QUESTION = "बदलाव अभी save नहीं हुए हैं। क्या आप यह page छोड़ना चाहते हैं?";

type BrowserNavigation = EventTarget & {
  currentEntry: { index: number } | null;
};

export function useUnsaved(dirty: boolean) {
  const changed = useRef(dirty);
  const fallback = useRef<{ hadHistory: boolean; sentinel: string } | null>(null);
  const current = useRef<{ url: string; state: unknown } | null>(null);

  useEffect(() => {
    changed.current = dirty;
    const navigation = (window as Window & { navigation?: BrowserNavigation }).navigation;
    if (dirty && !navigation?.currentEntry && !fallback.current) {
      const sentinel = window.crypto.randomUUID();
      fallback.current = { hadHistory: history.length > 1, sentinel };
      history.pushState({ ...history.state, unsaved: sentinel }, "", window.location.href);
    }
    current.current = { url: window.location.href, state: history.state };
  }, [dirty]);

  useEffect(() => {
    let confirmed = false;
    const confirmLeave = () => {
      if (confirmed || !changed.current) return true;
      if (!window.confirm(QUESTION)) return false;
      confirmed = true;
      window.setTimeout(() => { confirmed = false; }, 250);
      return true;
    };

    const navigation = (window as Window & { navigation?: BrowserNavigation }).navigation;
    const navigate = (e: Event) => {
      const event = e as Event & { navigationType: string; hashChange: boolean; destination: { sameDocument: boolean } };
      if (event.navigationType === "traverse" && event.destination.sameDocument && !event.hashChange && !confirmLeave()) {
        e.preventDefault();
      }
    };
    const back = (e: PopStateEvent) => {
      const guard = fallback.current;
      if (!guard || e.state?.unsaved === guard.sentinel) return;
      if (!confirmLeave()) {
        e.stopImmediatePropagation();
        history.pushState(current.current?.state, "", current.current?.url);
      } else {
        fallback.current = null;
        // Skip the duplicate entry inserted when the editor first became dirty.
        if (guard.hadHistory) {
          e.stopImmediatePropagation();
          history.back();
        }
      }
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (changed.current && !confirmed) e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest?.("a[href]");
      if (!link || link.hasAttribute("download") || link.getAttribute("target") === "_blank" || link.getAttribute("href")?.startsWith("#")) return;
      if (!confirmLeave()) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    navigation?.addEventListener("navigate", navigate);
    window.addEventListener("popstate", back, true);
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      navigation?.removeEventListener("navigate", navigate);
      window.removeEventListener("popstate", back, true);
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, []);
}

/** Moves focus to the first field marked invalid, after React has painted the errors. */
export const focusFirstInvalid = () =>
  setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
