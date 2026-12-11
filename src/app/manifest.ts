import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tally",
    short_name: "Tally",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#eef0ec",
    theme_color: "#eef0ec",
    id: "/",
    description: "Know where every rupee goes, and what’s left.",
    icons: [
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
      { src: "/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
