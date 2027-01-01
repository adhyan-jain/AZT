export const withdrawnTitle = "This story has been removed";
export const withdrawnText = "The publisher has removed it from the website.";
export const moreStories = "Read more stories";

export function withdrawnResponse(head: boolean) {
  return new Response(head ? null : `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${withdrawnTitle}</title><link rel="stylesheet" href="/withdrawn.css"></head><body><main><h1>${withdrawnTitle}</h1><p>${withdrawnText}</p><a href="/articles">${moreStories}</a></main></body></html>`, {
    status: 410,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

export function oldStoryLocation(location: string | null) {
  const match = location?.match(/^\/api\/articles\/([^/?#]+)$/);
  return match ? `/articles/${match[1]}` : undefined;
}
