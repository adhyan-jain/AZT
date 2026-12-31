"use client";

import Image from "@tiptap/extension-image";
import { Plugin } from "@tiptap/pm/state";
import { EditorContent, Extension, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useId, useRef, useState } from "react";
import ActionDialog, { type Ask } from "@/components/admin/action-dialog";
import { Notice } from "@/components/azt/messages";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/ui/fields";
import { errorMessage, getImageUrl, uploadFile } from "@/lib/api";
import { altMarks } from "@/lib/images";
import { toHtml } from "@/lib/text";

const MarkUndescribed = Extension.create({
  name: "markUndescribed",
  addProseMirrorPlugins: () => [new Plugin({ props: { decorations: (state) => altMarks(state.doc) } })],
});

/** Only what lib/sanitize.ts keeps; anything else would vanish on publish. */
const extensions = [
  StarterKit.configure({ heading: { levels: [2, 3] }, code: false, codeBlock: false, strike: false, underline: false, horizontalRule: false, link: { openOnClick: false } }),
  Image,
  MarkUndescribed,
];

export default function RichText({ label, value, onChange, editable = true, canUpload = true }: { label: string; value: string; onChange: (html: string) => void; editable?: boolean; canUpload?: boolean }) {
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const editor = useEditor({
    extensions,
    content: toHtml(value),
    immediatelyRender: false,
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
    editorProps: {
      attributes: { class: `${controlClass} article-content min-h-72 py-3`, role: "textbox", "aria-multiline": "true", "aria-labelledby": id },
    },
  });
  useEffect(() => { editor?.setEditable(editable, false); }, [editor, editable]);
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      h2: !!editor?.isActive("heading", { level: 2 }),
      bold: !!editor?.isActive("bold"),
      quote: !!editor?.isActive("blockquote"),
      list: !!editor?.isActive("bulletList"),
      // Set only while a picture is selected.
      alt: editor?.isActive("image") ? String(editor.getAttributes("image").alt ?? "") : null,
    }),
  });

  const chain = () => editor!.chain().focus();
  const tools = [
    { name: "उपशीर्षक", on: active?.h2, run: () => chain().toggleHeading({ level: 2 }).run() },
    { name: "गाढ़ा", on: active?.bold, run: () => chain().toggleBold().run() },
    { name: "उद्धरण", on: active?.quote, run: () => chain().toggleBlockquote().run() },
    { name: "सूची", on: active?.list, run: () => chain().toggleBulletList().run() },
  ];

  const altField = (value?: string) => ({ label: "तस्वीर में क्या है", type: "text" as const, value });
  const altText = "जो देख नहीं सकते, उन्हें यही पढ़कर सुनाया जाएगा।";

  function describe(value: string) {
    // The picture's place now; the dialog takes focus before it answers.
    const pos = editor!.state.selection.from;
    setAsk({
      title: "तस्वीर का विवरण बदलें",
      text: altText,
      confirm: "सहेजें",
      field: altField(value),
      run: (alt) => void chain().command(({ tr }) => !!tr.setNodeAttribute(pos, "alt", alt)).run(),
    });
  }

  async function insert(file: File, alt: string) {
    setBusy(true);
    setError("");
    try {
      const url = await uploadFile("image", file);
      chain().setImage({ src: getImageUrl(url), alt }).run();
    } catch (err) {
      setError(errorMessage(err, "तस्वीर अपलोड नहीं हो सकी।"));
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-ui font-bold">
        {label}
      </span>
      <div role="toolbar" aria-label="लिखावट" className="flex flex-wrap gap-2">
        {tools.map((t) => (
          <Button key={t.name} variant={t.on ? "dark" : "secondary"} aria-pressed={!!t.on} disabled={!editor} onClick={t.run}>
            {t.name}
          </Button>
        ))}
        <Button variant="secondary" busy={busy} disabled={!editor} hidden={!canUpload} onClick={() => picker.current?.click()}>
          तस्वीर
        </Button>
        {active?.alt != null && (
          <Button variant="secondary" onClick={() => describe(active.alt!)}>
            {active.alt.trim() ? "विवरण बदलें" : "विवरण लिखें"}
          </Button>
        )}
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file && canUpload) setAsk({ title: "तस्वीर का विवरण", text: altText, confirm: "तस्वीर जोड़ें", field: altField(), run: (alt) => void insert(file, alt) });
          }}
        />
      </div>
      <EditorContent editor={editor} />
      {error && <Notice tone="error">{error}</Notice>}
      <ActionDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}
