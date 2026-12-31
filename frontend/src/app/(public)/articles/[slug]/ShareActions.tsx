"use client";

import { useSyncExternalStore } from "react";
import { Link2, Share2 } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

const subscribe = () => () => {};
export default function ShareActions({ title, url, shareText }: { title: string; url: string; shareText?: string }) {
  const toast = useToast();
  const native = useSyncExternalStore(subscribe, () => !!navigator.share, () => false);
  const text = [title, shareText].filter(Boolean).join("\n");
  return (
    <>
      <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
        <Share2 aria-hidden className="size-5" />
        WhatsApp पर भेजें
      </a>
      {native && <Button variant="secondary" onClick={() => void navigator.share({ title, text, url }).catch((error: Error) => {
        if (error.name !== "AbortError") toast({ message: "लिंक साझा नहीं हो सका" });
      })}>साझा करें</Button>}
      <Button
        variant="secondary"
        onClick={() =>
          navigator.clipboard.writeText(url).then(
            () => toast({ message: "लिंक कॉपी हो गया" }),
            () => toast({ message: "लिंक कॉपी नहीं हो सका" }),
          )
        }
      >
        <Link2 aria-hidden className="size-5" />
        लिंक कॉपी करें
      </Button>
    </>
  );
}
