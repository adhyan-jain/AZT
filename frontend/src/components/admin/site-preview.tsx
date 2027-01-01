"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Notice } from "@/components/azt/messages";
import { PublicHome } from "@/components/azt/public-home";
import { ContentBody } from "@/components/azt/site-content";
import PublicHeader from "@/components/shell/public-header";
import SiteFooter from "@/components/shell/site-footer";
import type { HomeData } from "@/lib/home-content";
import { publicFont } from "@/lib/public-font";
import { mediaUrl } from "@/lib/site-content";
import { Choice } from "./site-fields";
import type { Payload, Section } from "./site-document-fields";
import "@/app/(public)/reader.css";

export default function SitePreview({ section, value, data, now }: { section: Section; value: Payload; data?: HomeData; now: number }) {
  const [width, setWidth] = useState("phone");
  const [body, setBody] = useState<HTMLElement>();
  return <section aria-label="Preview" className="space-y-3 border border-border p-3">
    <Choice label="Preview size" value={width} onChange={(event) => setWidth(event.target.value)}
      options={[{ value: "phone", label: "Phone" }, { value: "desktop", label: "Desktop" }]} />
    <div className="overflow-x-auto">
      <iframe title="Preview" className="mx-auto block h-[36rem] border border-border"
        style={{ width: width === "phone" ? "360px" : "1100px", maxWidth: width === "phone" ? "100%" : undefined }}
        srcDoc='<!doctype html><html lang="hi"><head><meta charset="utf-8"></head><body></body></html>'
        onLoad={(event) => {
          const doc = event.currentTarget.contentDocument;
          if (!doc) return;
          doc.documentElement.className = document.documentElement.className;
          doc.body.className = document.body.className;
          for (const node of document.querySelectorAll("style, link[rel=stylesheet]")) doc.head.append(node.cloneNode(true));
          setBody(doc.body);
        }} />
      {body && createPortal(<div className={`public-site min-h-dvh ${publicFont.variable}`}>
        {section === "menus" ? <PublicHeader groups={value.groups} fontClass={publicFont.variable} container={body} />
          : section === "footer" ? <SiteFooter footer={{ description: value.description ?? "", groups: value.groups ?? [] }} />
          : section === "social" ? <SiteFooter social={value.links} />
          : section === "home" && data ? <PublicHome blocks={value.blocks ?? []} circles={value.stories} data={data} now={now} editorial previewContainer={body} />
          : <div className="page-wrap public-page space-y-3">
            {value.title && <h1>{value.title}</h1>}
            {section === "publication" && value.tagline && <p>{value.tagline}</p>}
            {value.description && <p>{value.description}</p>}
            {value.text && <Notice tone="info">{value.text}</Notice>}
            {value.shareText && <p>{value.shareText}</p>}
            {value.picture && <ContentBody body={`<img src="${mediaUrl(value.picture)}" alt="">`} />}
            <ContentBody body={value.body ?? value.details ?? ""} />
          </div>}
      </div>, body)}
    </div>
  </section>;
}
