import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import InstallPrompt from "@/components/InstallPrompt";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Fasalka Live | Casharada & Dib u Eegista",
  description:
    "Casharada live-ka ah ee ardayda iyo macalimiinta — screen share tayo sare leh, chat, iyo dib u eegis.",
  applicationName: "Fasalka Live",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Fasalka Live",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/pwa-icon/192", sizes: "192x192", type: "image/png" },
      { url: "/pwa-icon/512", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/pwa-icon/180", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="so" className={`dark ${geist.variable} ${geistMono.variable}`}>
      <body className="min-h-screen bg-canvas text-ink">
        {children}
        <InstallPrompt />
      </body>
    </html>
  );
}
