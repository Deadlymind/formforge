import type { MetadataRoute } from "next";
import { pages, site } from "@/site/info";

export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", ...pages.map((page) => page.href), "/privacy/"].map((path) => ({ url: site.url + path }));
}
