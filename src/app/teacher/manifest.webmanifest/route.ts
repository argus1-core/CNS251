import { NextResponse } from "next/server";

export const runtime = "edge";

export function GET() {
  const manifest = {
    id: "/teacher",
    name: "CNS251 — Macalimiinta",
    short_name: "CNS251 Macalin",
    description:
      "Qaybta macalimiinta ee CNS251 — fur cashar live ah oo 4K ah kana eeg tirada ardayda.",
    start_url: "/teacher?source=app",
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

  return NextResponse.json(manifest, {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
    },
  });
}
