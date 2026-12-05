import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CNS251",
    short_name: "CNS251",
    description:
      "Casharada live-ka ah ee ardayda iyo macalimiinta — screen share tayo sare leh, chat, iyo dib u eegis.",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0a0a0b",
    theme_color: "#0a0a0b",
    lang: "so",
    categories: ["education"],
    icons: [
      { src: "/pwa-icon/192?v=2", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512?v=2", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512?maskable=1&v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
