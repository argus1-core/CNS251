import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "CNS251 — Macalimiinta",
  applicationName: "CNS251 Macalin",
  manifest: "/teacher/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "CNS251 Macalin",
    statusBarStyle: "black-translucent",
  },
};

export default function TeacherLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
