import type { Node } from "@tiptap/pm/model";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

function marker() {
  const el = document.createElement("span");
  el.className = "no-alt-mark";
  el.textContent = "⚠ No description written for this image";
  return el;
}

/**
 * Editor-only marks on body pictures without a description. Decorations are
 * not part of the document, so they can never reach the saved HTML.
 */
export function altMarks(doc: Node) {
  const marks: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "image" || node.attrs.alt?.trim()) return;
    marks.push(Decoration.widget(pos, marker, { side: -1, key: "no-alt" }), Decoration.node(pos, pos + node.nodeSize, { class: "no-alt" }));
  });
  return DecorationSet.create(doc, marks);
}
