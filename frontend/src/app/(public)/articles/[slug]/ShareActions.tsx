"use client";

import { Link2, Share2 } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export default function ShareActions({ title, url }: { title: string; url: string }) {
  const toast = useToast();
  return (
    <>
      <a href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
        <Share2 aria-hidden className="size-5" />
        WhatsApp पर भेजें
      </a>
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
