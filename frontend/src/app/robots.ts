import type { MetadataRoute } from "next";
import { canonicalUrl } from "@/lib/metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/login", "/invite", "/dev", "/submission-status", "/events/entry", "/api/"] },
    sitemap: canonicalUrl("/sitemap.xml"),
  };
}
