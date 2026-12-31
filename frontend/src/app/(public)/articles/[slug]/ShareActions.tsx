"use client";

import { useSyncExternalStore } from "react";
import { Link2, Share2 } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { useToast } from "@/components/ui/toast";

const subscribe = () => () => {};
export default function ShareActions({ storyId, title, url, shareText }: { storyId: number; title: string; url: string; shareText?: string }) {
  const toast = useToast();
  const native = useSyncExternalStore(subscribe, () => !!navigator.share, () => false);
  const text = [title, shareText].filter(Boolean).join("\n");
  const clicked = (channel: "whatsapp" | "native" | "copy") => track({ metric: "share_click", target: "story", id: storyId, channel });
  return (
    <>
      <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noreferrer" onClick={() => clicked("whatsapp")} className={buttonClass("secondary")}>
        <Share2 aria-hidden className="size-5" />
        WhatsApp पर भेजें
      </a>
      {native && <Button variant="secondary" onClick={() => {
        clicked("native");
        void navigator.share({ title, text, url }).catch((error: Error) => {
          if (error.name !== "AbortError") toast({ message: "लिंक साझा नहीं हो सका" });
        });
      }}>साझा करें</Button>}
      <Button
        variant="secondary"
        onClick={() => {
          clicked("copy");
          void navigator.clipboard.writeText(url).then(
            () => toast({ message: "लिंक कॉपी हो गया" }),
            () => toast({ message: "लिंक कॉपी नहीं हो सका" }),
          );
        }}
      >
        <Link2 aria-hidden className="size-5" />
        लिंक कॉपी करें
      </Button>
    </>
  );
}
