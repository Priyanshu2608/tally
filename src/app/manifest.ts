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
    icons: [{ src: "/apple-icon", sizes: "180x180", type: "image/png" }],
  };
}
