import type { MetadataRoute } from "next";
import { site } from "@/lib/nav";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/login", "/dev"] },
    sitemap: `${site.url}/sitemap.xml`,
  };
}
