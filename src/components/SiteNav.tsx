"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, Home, ShieldCheck, LayoutDashboard } from "lucide-react";

const LINKS = [
  { href: "/", label: "Ardayda", icon: Home },
  { href: "/teacher", label: "Macalimiinta", icon: GraduationCap },
  { href: "/admin", label: "Admin", icon: ShieldCheck },
] as const;

/** Desktop: inline links. Used in every page header so all areas connect. */
export function NavLinks({ exclude = [] as string[] }: { exclude?: string[] }) {
  const pathname = usePathname();
  const [teacherName, setTeacherName] = useState<string | null>(null);

  useEffect(() => {
    try {
      setTeacherName(sessionStorage.getItem("cn251_teacher_name"));
    } catch {}
  }, [pathname]);

  return (
    <nav className="flex items-center gap-1.5" aria-label="Qaybaha app-ka">
      {LINKS.filter((l) => !exclude.includes(l.href)).map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname?.startsWith(href);
        const text = href === "/teacher" && teacherName ? "Dashboard-kaaga" : label;
        const RenderIcon = href === "/teacher" && teacherName ? LayoutDashboard : Icon;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`btn btn-sm ${active ? "bg-surface-2 text-ink" : "btn-ghost"}`}
          >
            <RenderIcon className="h-4 w-4" />
            <span>{text}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Mobile: fixed bottom tab bar, hidden on student home and live room. */
export function MobileTabBar() {
  const pathname = usePathname();
  if (pathname === "/" || pathname?.startsWith("/room/")) return null;

  return (
    <nav
      aria-label="Qaybaha app-ka"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <ul className="grid grid-cols-3">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname?.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                  active ? "text-ink" : "text-ink-3 hover:text-ink-2"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
