"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, Home, ShieldCheck } from "lucide-react";

const LINKS = [
  { href: "/", label: "Ardayda", icon: Home },
  { href: "/teacher", label: "Macalimiinta", icon: GraduationCap },
  { href: "/admin", label: "Admin", icon: ShieldCheck },
] as const;

type Role = "admin" | "teacher" | "student";

function detectRole(pathname: string | null): Role {
  if (typeof window === "undefined") return "student";
  try {
    if (sessionStorage.getItem("cn251_admin_auth") === "true") {
      return "admin";
    }
    if (sessionStorage.getItem("cn251_teacher_id") || pathname?.startsWith("/teacher")) {
      return "teacher";
    }
  } catch {}
  return "student";
}

function getVisibleLinks(role: Role, pathname: string | null) {
  if (role === "admin") return [...LINKS];
  if (role === "teacher") return LINKS.filter((l) => l.href !== "/admin");
  if (pathname?.startsWith("/admin")) return LINKS.filter((l) => l.href === "/admin");
  return [];
}

/** Desktop: role-based inline links. Hidden completely for students. */
export function NavLinks({ exclude = [] as string[] }: { exclude?: string[] }) {
  const pathname = usePathname();
  const [role, setRole] = useState<Role>("student");

  useEffect(() => {
    const sync = () => setRole(detectRole(pathname));
    sync();
    window.addEventListener("cn251-role-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("cn251-role-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);

  const visible = getVisibleLinks(role, pathname).filter(
    (l) => !exclude.includes(l.href)
  );
  if (visible.length === 0) return null;

  return (
    <nav className="flex items-center gap-1.5" aria-label="Qaybaha app-ka">
      {visible.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname?.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`btn btn-sm ${active ? "bg-surface-2 text-ink" : "btn-ghost"}`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Mobile: fixed bottom tab bar, only visible for logged-in Teacher (2 tabs) or Admin (3 tabs). */
export function MobileTabBar() {
  const pathname = usePathname();
  const [role, setRole] = useState<Role>("student");

  useEffect(() => {
    const sync = () => setRole(detectRole(pathname));
    sync();
    window.addEventListener("cn251-role-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("cn251-role-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);

  if (pathname?.startsWith("/room/")) return null;

  const visible = getVisibleLinks(role, pathname);
  if (visible.length <= 1) return null;

  return (
    <nav
      aria-label="Qaybaha app-ka"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <ul className={`grid ${visible.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {visible.map(({ href, label, icon: Icon }) => {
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
