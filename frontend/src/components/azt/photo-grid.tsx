"use client";

import { useRef, useState } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import { X } from "lucide-react";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import type { MediaPicture } from "@/lib/site-content";
import { Picture } from "./site-content";

export function PhotoGrid({ pictures }: { pictures: MediaPicture[] }) {
  const [selected, setSelected] = useState<MediaPicture>();
  const source = useRef<HTMLButtonElement>(null);
  return <Dialog open={!!selected} onOpenChange={(open) => { if (!open) setSelected(undefined); }}>
    <ul className="public-gallery">
      {pictures.map((photo, index) => <li key={`${photo.url}-${index}`}>
        <button type="button" aria-haspopup="dialog" aria-label={photo.caption || photo.alt || `तस्वीर ${index + 1} खोलें`}
          onClick={(event) => { source.current = event.currentTarget; setSelected(photo); }}>
          <Picture picture={photo} />
        </button>
      </li>)}
    </ul>
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-40 bg-[#0a0c2ded]" />
      <RadixDialog.Content className="public-gallery-dialog p-3" aria-describedby={undefined}
        onCloseAutoFocus={(event) => { event.preventDefault(); source.current?.focus(); }}>
        <RadixDialog.Title className="sr-only">Photo</RadixDialog.Title>
        <DialogClose className="mb-3 ml-auto flex size-11 items-center justify-center rounded-full bg-white text-[#243090]" aria-label="बंद करें">
          <X aria-hidden />
        </DialogClose>
        {selected && <div className="mx-auto w-fit text-center">
          <Picture picture={selected} />
        </div>}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  </Dialog>;
}
