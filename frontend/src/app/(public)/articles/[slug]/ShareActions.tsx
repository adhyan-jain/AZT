"use client";

import { useRef, useState } from "react";
import { Link2, Share2 } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/fields";
import { track } from "@/lib/analytics";
import { useToast } from "@/components/ui/toast";

export default function ShareActions({ storyId, title, url, shareText, compact = false }: {
  storyId: number; title: string; url: string; shareText?: string; compact?: boolean;
}) {
  const toast = useToast();
  const [manual, setManual] = useState(false);
  const initiator = useRef<HTMLButtonElement>(null);
  const text = [title, shareText].filter(Boolean).join("\n");
  const clicked = (channel: "whatsapp" | "native" | "copy") => track({ metric: "share_click", target: "story", id: storyId, channel });

  async function copy(recordClick = true) {
    if (recordClick) clicked("copy");
    try {
      await navigator.clipboard.writeText(url);
      toast({ message: "लिंक कॉपी हो गया" });
    } catch {
      setManual(true);
    }
  }

  async function share() {
    if (navigator.share) {
      clicked("native");
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
      await copy(false);
      return;
    }
    await copy();
  }

  return (
    <>
      <Button variant={compact ? "primary" : "secondary"} onClick={(event) => {
        initiator.current = event.currentTarget;
        void share();
      }}>
        <Share2 aria-hidden className="size-5" />
        साझा करें
      </Button>
      {!compact && <>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} target="_blank" rel="noreferrer"
          onClick={() => clicked("whatsapp")} className={buttonClass("secondary")}>
          WhatsApp पर भेजें
        </a>
        <Button variant="secondary" onClick={(event) => {
          initiator.current = event.currentTarget;
          void copy();
        }}>
          <Link2 aria-hidden className="size-5" />
          लिंक कॉपी करें
        </Button>
      </>}
      <Dialog open={manual} onOpenChange={setManual}>
        <DialogContent title="Share Link" onCloseAutoFocus={(event) => {
          event.preventDefault();
          initiator.current?.focus();
        }}>
          <Field label="खबर का लिंक" help="लिंक अपने आप कॉपी नहीं हुआ। इसे चुनकर कॉपी करें।">
            {(props) => <Input {...props} readOnly value={url} onFocus={(event) => event.currentTarget.select()} />}
          </Field>
        </DialogContent>
      </Dialog>
    </>
  );
}
