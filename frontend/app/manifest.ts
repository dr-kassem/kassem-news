import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "قاسم نيوز - Kassem News",
    short_name: "قاسم نيوز",
    description: "تغطية إخبارية عالمية مع تركيز خاص على لبنان والشرق الأوسط.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui", "browser"],
    orientation: "any",
    background_color: "#fafaf9",
    theme_color: "#ea580c",
    lang: "ar",
    dir: "rtl",
    categories: ["news", "politics", "magazines"],
    prefer_related_applications: false,
    icons: [
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-256.png",
        sizes: "256x256",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
    shortcuts: [
      {
        name: "عاجل",
        short_name: "عاجل",
        url: "/breaking",
        description: "آخر الأخبار العاجلة",
      },
      {
        name: "تحليلات كاييروس",
        short_name: "كاييروس",
        url: "/kairos",
        description: "تحليلات كاييروس إيه آي",
      },
      {
        name: "خريطة الضربات",
        short_name: "الضربات",
        url: "/strikes",
        description: "خريطة الضربات التفاعلية",
      },
    ],
  };
}
