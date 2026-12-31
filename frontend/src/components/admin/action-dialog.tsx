"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/fields";

export type Ask = {
  title: string;
  text: string;
  confirm: string;
  /** Extra value the action needs. */
  field?: { label: string; type: "text" | "datetime-local"; value?: string };
  /** A second, required, free-text value. */
  note?: { label: string };
  run: (value: string, note: string) => void;
};

/** Confirmation, with an optional required reason, note or time. */
export default function ActionDialog({ ask, onClose }: { ask: Ask | null; onClose: () => void }) {
  return (
    <Dialog open={!!ask} onOpenChange={(open) => !open && onClose()}>
      {ask && (
        <DialogContent title={ask.title} description={ask.text}>
          <Body key={ask.title} ask={ask} onClose={onClose} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function Body({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const [value, setValue] = useState(ask.field?.value ?? "");
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // React bubbles a portal's submit to the form that opened the dialog.
        e.stopPropagation();
        if ((ask.field && !value.trim()) || (ask.note && !note.trim())) return setMissing(true);
        onClose();
        ask.run(value.trim(), note.trim());
      }}
    >
      {ask.field && (
        <Field label={ask.field.label} error={missing && !value.trim() ? "यह भरना ज़रूरी है।" : undefined}>
          {(p) =>
            ask.field!.type === "text" ? (
              <Textarea {...p} rows={3} value={value} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <Input {...p} type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
            )
          }
        </Field>
      )}
      {ask.note && (
        <Field label={ask.note.label} error={missing && !note.trim() ? "यह भरना ज़रूरी है।" : undefined}>
          {(p) => <Textarea {...p} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <DialogClose asChild>
          <Button variant="secondary">रहने दें</Button>
        </DialogClose>
        <Button type="submit">{ask.confirm}</Button>
      </div>
    </form>
  );
}
