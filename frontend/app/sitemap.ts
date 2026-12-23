import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.SITE_URL || "https://kassem-news.onrender.com";
  return [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/breaking`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${base}/strikes`, changeFrequency: "hourly", priority: 0.8 },
    { url: `${base}/download`, changeFrequency: "weekly", priority: 0.5 },
  ];
}
