"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Users,
  Clock,
  ArrowUpRight,
  Radio,
  CalendarDays,
  MonitorPlay,
} from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { Announcement, AppSettings, Meeting } from "@/types/database";
import MaintenanceScreen from "@/components/MaintenanceScreen";
import SupabaseSetupBanner from "@/components/SupabaseSetupBanner";
import Brand from "@/components/Brand";
import { InstallButton } from "@/components/InstallPrompt";
import { NavLinks } from "@/components/SiteNav";

export default function StudentHomePage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [liveMeetings, setLiveMeetings] = useState<Meeting[]>([]);
  const [recentMeetings, setRecentMeetings] = useState<Meeting[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  // Rendered on the client only: server and browser format dates differently.
  const [today, setToday] = useState("");
  useEffect(() => {
    setToday(
      new Date().toLocaleDateString("so-SO", {
        weekday: "long",
        day: "numeric",
        month: "long",
      })
    );
  }, []);

  const fetchData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    const supabase = getSupabase();

    const [settingsRes, liveRes, recentRes, annRes] = await Promise.all([
      supabase.from("app_settings").select("*").eq("id", 1).single(),
      supabase
        .from("meetings")
        .select("*")
        .eq("is_live", true)
        .order("started_at", { ascending: false }),
      supabase
        .from("meetings")
        .select("*")
        .eq("is_live", false)
        .order("started_at", { ascending: false })
        .limit(6),
      supabase
        .from("announcements")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false }),
    ]);

    if (settingsRes.data) setSettings(settingsRes.data);
    if (liveRes.data) setLiveMeetings(liveRes.data);
    if (recentRes.data) setRecentMeetings(recentRes.data);
    if (annRes.data) setAnnouncements(annRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
    if (!isSupabaseConfigured) return;

    const supabase = getSupabase();
    const channel = supabase
      .channel("student-home-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "meetings" },
        () => fetchData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "announcements" },
        () => fetchData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings" },
        () => fetchData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

  // If Admin locked the app for updates/maintenance
  if (settings?.is_maintenance) {
    return (
      <MaintenanceScreen
        appName={settings.app_name}
        message={settings.maintenance_message}
      />
    );
  }

  const formatElapsed = (startedAt: string) => {
    const mins = Math.max(
      1,
      Math.floor((Date.now() - new Date(startedAt).getTime()) / 60000)
    );
    return `${mins} daqiiqo`;
  };


  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Brand name={settings?.app_name || "Fasalka Live"} sub="CN251" />

          <div className="flex items-center gap-2">
            <NavLinks exclude={["/"]} />
            <span className="chip hidden lg:inline-flex">
              {liveMeetings.length > 0 ? (
                <>
                  <span className="live-dot" />
                  {liveMeetings.length} live hadda
                </>
              ) : (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                  Diyaar
                </>
              )}
            </span>
            <InstallButton />
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="grid-backdrop pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-14 sm:px-6 sm:pb-16 sm:pt-20">
          <p className="eyebrow mb-4 flex items-center gap-2 animate-fade-up">
            <CalendarDays className="h-3.5 w-3.5" />
            <span className="min-h-[1em]">{today || " "}</span>
          </p>
          <h1 className="max-w-2xl text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl animate-fade-up [animation-delay:60ms]">
            Fasalkaaga, live.
            <span className="block text-ink-3">Meel kasta oo aad joogto.</span>
          </h1>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-ink-2 animate-fade-up [animation-delay:120ms]">
            Ku biir casharada dib u eegista marka macalinku bilaabo — shaashad nadiif ah,
            cod cad, iyo su&apos;aalo toos ah.
          </p>

          <dl className="mt-10 grid max-w-xl grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface/70 animate-fade-up [animation-delay:180ms]">
            <Stat label="Live hadda" value={loading ? "–" : liveMeetings.length} live={liveMeetings.length > 0} />
            <Stat label="Casharo dhow" value={loading ? "–" : recentMeetings.length} />
            <Stat label="Ogeysiisyo" value={loading ? "–" : announcements.length} />
          </dl>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        {!isSupabaseConfigured && <SupabaseSetupBanner />}

        {/* LIVE MEETINGS */}
        <section className="mb-14">
          <SectionHeader
            title="Hadda socda"
            hint="Riix si aad isla markiiba ugu biirto"
            icon={<Radio className="h-4 w-4" />}
          />

          {loading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2].map((i) => (
                <div key={i} className="skeleton h-[168px]" />
              ))}
            </div>
          ) : liveMeetings.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {liveMeetings.map((meeting, i) => (
                <Link
                  key={meeting.id}
                  href={`/room/${meeting.id}`}
                  style={{ animationDelay: `${i * 60}ms` }}
                  className="card group relative flex flex-col p-5 transition-colors hover:border-line-strong hover:bg-surface-2 animate-fade-up sm:p-6"
                >
                  <div className="mb-5 flex items-center justify-between">
                    <span className="live-badge">
                      <span className="live-dot" />
                      Live
                    </span>
                    <div className="flex items-center gap-4 text-xs text-ink-3">
                      <span className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" />
                        <span className="font-mono text-ink-2">{meeting.current_viewers}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        <span className="text-ink-2">{formatElapsed(meeting.started_at)}</span>
                      </span>
                    </div>
                  </div>

                  <p className="eyebrow mb-1.5 text-accent-ink">{meeting.subject}</p>
                  <h3 className="text-lg font-semibold tracking-tight text-ink">{meeting.title}</h3>

                  <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={meeting.teacher_name} />
                      <div className="leading-tight">
                        <p className="text-sm font-medium text-ink">{meeting.teacher_name}</p>
                        <p className="text-xs text-ink-3">Macalinka</p>
                      </div>
                    </div>
                    <span className="btn btn-primary btn-sm">
                      Ku biir
                      <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="card flex flex-col items-center px-6 py-14 text-center">
              <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-ink-3">
                <MonitorPlay className="h-5 w-5" />
              </span>
              <h3 className="text-base font-semibold text-ink">Hadda cashar live ah ma socdo</h3>
              <p className="mt-1.5 max-w-sm text-sm text-ink-2">
                Marka macalinku bilaabo, casharku halkan ayuu isla markiiba ka soo muuqanayaa — bogga looma baahna in dib loo furo.
              </p>
            </div>
          )}
        </section>

        {/* ANNOUNCEMENTS */}
        {announcements.length > 0 && (
          <section className="mb-14">
            <SectionHeader title="Ogeysiisyada" hint={`${announcements.length}`} />
            <div className="card divide-y divide-line overflow-hidden">
              {announcements.map((ann) => (
                <article key={ann.id} className="relative flex gap-4 p-5 sm:px-6">
                  <span className="absolute left-0 top-5 bottom-5 w-[2px] rounded-full bg-warn" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h3 className="font-medium text-ink">{ann.title}</h3>
                      <time className="text-xs text-ink-3">
                        {new Date(ann.created_at).toLocaleDateString("so-SO", { day: "numeric", month: "short" })}
                      </time>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-ink-2">{ann.message}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* RECENT SESSIONS */}
        {recentMeetings.length > 0 && (
          <section>
            <SectionHeader title="Casharadii ugu dambeeyay" />
            <div className="card overflow-hidden">
              <div className="hidden grid-cols-[1.6fr_1fr_0.7fr_0.7fr_0.8fr] gap-4 border-b border-line px-6 py-3 text-xs font-medium text-ink-3 md:grid">
                <span>Casharka</span>
                <span>Macalinka</span>
                <span>Mudada</span>
                <span>Arday</span>
                <span className="text-right">Taariikh</span>
              </div>
              <ul className="divide-y divide-line">
                {recentMeetings.map((m) => (
                  <li
                    key={m.id}
                    className="grid grid-cols-2 gap-x-4 gap-y-1 px-5 py-4 transition-colors hover:bg-surface-2 md:grid-cols-[1.6fr_1fr_0.7fr_0.7fr_0.8fr] md:items-center md:px-6"
                  >
                    <div className="col-span-2 min-w-0 md:col-span-1">
                      <p className="truncate text-sm font-medium text-ink">{m.title}</p>
                      <p className="text-xs text-ink-3">{m.subject}</p>
                    </div>
                    <p className="text-sm text-ink-2 md:block">{m.teacher_name}</p>
                    <p className="text-right font-mono text-xs text-ink-2 md:text-left md:text-sm">
                      {m.duration_minutes}
                      <span className="ml-1 font-sans text-ink-3">daq</span>
                    </p>
                    <p className="font-mono text-xs text-ink-2 md:text-sm">
                      {m.peak_viewers}
                      <span className="ml-1 font-sans text-ink-3">arday</span>
                    </p>
                    <p className="text-right text-xs text-ink-3">
                      {new Date(m.started_at).toLocaleDateString("so-SO")}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-xs text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>© {new Date().getFullYear()} {settings?.app_name || "Fasalka Live"}</span>
          <span>Casharada live-ka & dib u eegista</span>
        </div>
      </footer>
    </div>
  );
}

function Stat({ label, value, live }: { label: string; value: number | string; live?: boolean }) {
  return (
    <div className="px-4 py-3.5 sm:px-5">
      <dt className="flex items-center gap-1.5 text-xs text-ink-3">
        {live && <span className="live-dot" />}
        {label}
      </dt>
      <dd className="mt-1 font-mono text-xl font-medium tracking-tight text-ink">{value}</dd>
    </div>
  );
}

function SectionHeader({
  title,
  hint,
  icon,
}: {
  title: string;
  hint?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
        {icon && <span className="text-ink-3">{icon}</span>}
        {title}
      </h2>
      {hint && <span className="text-xs text-ink-3">{hint}</span>}
    </div>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line-strong bg-surface-3 text-[11px] font-semibold text-ink-2">
      {initials || "M"}
    </span>
  );
}
