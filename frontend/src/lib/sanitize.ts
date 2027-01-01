import sanitizeHtml from "sanitize-html";
import { highlightSegments } from "./search-highlight.ts";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Stored article body to safe HTML. Text typed without tags becomes paragraphs at blank lines. */
export function articleHtml(content: string, highlights: string[] = []) {
  const html = /<\/?[a-z][^>]*>/i.test(content)
    ? content
    : content
        .split(/\n\s*\n/)
        .filter((p) => p.trim())
        .map((p) => `<p>${escape(p.trim()).replace(/\n/g, "<br>")}</p>`)
        .join("");

  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "a", "img", "figure", "figcaption", "strong", "b", "em", "i"],
    allowedAttributes: { a: ["href", "title", "rel"], img: ["src", "alt", "width", "height", "loading"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    textFilter: highlights.length ? (text) => highlightSegments(text, highlights.map(escape))
      .map((part) => part.hit ? `<mark>${part.text}</mark>` : part.text).join("") : undefined,
    transformTags: { h1: "h2", a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer nofollow" }) },
  });
}

/** Takes the loose photos out of sanitised story HTML. A captioned <figure> stays where it is. */
export function liftPhotos(html: string) {
  const photos: { src: string; alt: string }[] = [];
  const rest = html.replace(/<figure>[\s\S]*?<\/figure>|<img\b[^>]*>/g, (tag) => {
    if (tag.startsWith("<figure")) return tag;
    const src = /\ssrc="([^"]+)"/.exec(tag)?.[1];
    if (src) photos.push({ src, alt: /\salt="([^"]*)"/.exec(tag)?.[1] ?? "" });
    return "";
  });
  return { html: rest, photos };
}
