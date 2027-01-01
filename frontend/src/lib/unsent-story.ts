import sanitizeHtml from "sanitize-html";

type Copy = { title: string; excerpt: string; content: string };
type StorageAccess = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;
const prefix = "azt-unsent-story:";
const key = (user: number, story: string) => `${prefix}${user}:${story}`;
const stripContact = (value: string) => value
  .replace(/[\u00ad\u200b\u2060\ufeff]/gu, "")
  .replace(/(?:\b(?:https?:\/\/|(?:mailto|tel):)|\/api\/)[^\s<>"']+/giu, "[link]")
  .replace(/[\p{L}\p{M}\p{N}._%+-]+[@＠][\p{L}\p{M}\p{N}.-]+\.[\p{L}\p{M}]{2,}/gu, "[email]")
  .replace(/(?<!\p{Nd})(?:[+＋]?\p{Nd}[\s().-]*){6,}\p{Nd}(?!\p{Nd})/gu, "[number]");

export function safeStoryCopy(copy: Copy): Copy {
  const formatted = sanitizeHtml(copy.content, {
    allowedTags: ["p", "br", "h2", "h3", "ul", "ol", "li", "blockquote", "strong", "em", "i", "b"],
    allowedAttributes: {},
  });
  const text = formatted
    .replace(/<\/?(?:p|br|h2|h3|li|blockquote)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  const safeText = stripContact(text);
  return {
    title: stripContact(copy.title),
    excerpt: stripContact(copy.excerpt),
    // Read through inline formatting so a split phone number or email cannot survive redaction.
    content: safeText === text ? formatted : safeText.trim().split(/\n+/).map((line) => `<p>${line}</p>`).join(""),
  };
}

export function storyCopyStorage(): StorageAccess | undefined {
  try { return window.sessionStorage; } catch { return undefined; }
}

export function readStoryCopy(store: StorageAccess | undefined, user: number, story: string) {
  try {
    const { title, excerpt, content, version } = JSON.parse(store?.getItem(key(user, story)) ?? "{}");
    return typeof title === "string" && typeof excerpt === "string" && typeof content === "string" && Number.isSafeInteger(version)
      ? { ...safeStoryCopy({ title, excerpt, content }), version: version as number } : null;
  } catch {
    return null;
  }
}

export function writeStoryCopy(store: StorageAccess | undefined, user: number, story: string, copy: Copy, version: number) {
  try {
    store?.setItem(key(user, story), JSON.stringify({ ...safeStoryCopy(copy), version }));
  } catch {
    // The editor still retains the original copy in memory when storage is unavailable.
  }
}

export function clearStoryCopy(store: StorageAccess | undefined, user: number, story: string) {
  try { store?.removeItem(key(user, story)); } catch {}
}

export function clearStoryCopies(store: StorageAccess | undefined) {
  if (!store) return;
  try {
    for (let i = store.length - 1; i >= 0; i--) {
      const name = store.key(i);
      if (name?.startsWith(prefix)) store.removeItem(name);
    }
  } catch {}
}
