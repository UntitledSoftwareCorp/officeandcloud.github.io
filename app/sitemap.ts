import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const siteUrl = "https://officeandcloud.com";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
