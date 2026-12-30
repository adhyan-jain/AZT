"use client";

import { Toast as T } from "radix-ui";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type ToastInput = { message: string; onUndo?: () => void };

const Ctx = createContext<(t: ToastInput) => void>(() => {});

/** `useToast()({ message, onUndo })` */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<(ToastInput & { id: number })[]>([]);
  const push = useCallback((t: ToastInput) => setItems((all) => [...all, { ...t, id: Date.now() + Math.random() }]), []);
  const drop = (id: number) => setItems((all) => all.filter((t) => t.id !== id));

  return (
    <Ctx.Provider value={push}>
      <T.Provider label="सूचना" duration={8000}>
        {children}
        {items.map((t) => (
          <T.Root
            key={t.id}
            onOpenChange={(open) => !open && drop(t.id)}
            className="on-dark flex flex-wrap items-center gap-x-4 rounded-control bg-charcoal px-4 py-2 text-white shadow-lg"
          >
            <T.Title className="flex-1">{t.message}</T.Title>
            {t.onUndo && (
              <T.Action altText="वापस लाएँ" onClick={t.onUndo} className="min-h-11 font-semibold text-gold-light underline underline-offset-4">
                वापस लाएँ
              </T.Action>
            )}
            <T.Close className="min-h-11 font-semibold">ठीक है</T.Close>
          </T.Root>
        ))}
        <T.Viewport
          label="सूचनाएँ ({hotkey})"
          className="fixed right-4 bottom-20 z-50 flex w-[min(28rem,calc(100vw-2rem))] flex-col gap-2 md:bottom-4"
        />
      </T.Provider>
    </Ctx.Provider>
  );
}
