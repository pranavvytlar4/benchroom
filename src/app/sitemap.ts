import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

  return [
    {
      url: baseUrl,
      lastModified: new Date("2026-12-12"),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
}
