import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "CNS251 — Admin",
  applicationName: "CNS251 Admin",
  manifest: "/admin/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "CNS251 Admin",
    statusBarStyle: "black-translucent",
  },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
