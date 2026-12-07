"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Eye,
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
          <Brand name="CNS251" sub="Fasalka Live" />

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
            hint="Riix si aad isla markiiba u daawato — magac looma baahna"
            icon={<Radio className="h-4 w-4" />}
          />

          {loading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2].map((i) => (
                <div key={i} className="skeleton h-[168px]" />
              ))}
            </div>
          ) : liveMeetings.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {liveMeetings.map((meeting, i) => (
                <Link
                  key={meeting.id}
                  href={`/room/${meeting.id}`}
                  style={{ animationDelay: `${i * 60}ms` }}
                  className="group flex flex-col animate-fade-up"
                >
                  {/* Stream thumbnail */}
                  <div className="relative aspect-video overflow-hidden rounded-xl border border-line bg-surface transition-[transform,border-color] duration-200 group-hover:-translate-y-1 group-hover:border-live/60">
                    <div
                      className="absolute inset-0 opacity-90"
                      style={{ background: thumbGradient(meeting.subject) }}
                    />
                    <div className="grid-backdrop absolute inset-0 opacity-60" />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-black/30 text-white/90 backdrop-blur-sm transition-transform duration-200 group-hover:scale-110">
                        <MonitorPlay className="h-6 w-6" />
                      </span>
                    </div>
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-live px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                      Live
                    </span>
                    <span className="absolute bottom-2.5 left-2.5 flex items-center gap-1 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                      <Eye className="h-3 w-3" />
                      <span className="font-mono">{meeting.current_viewers}</span> daawade
                    </span>
                    <span className="absolute bottom-2.5 right-2.5 flex items-center gap-1 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                      <Clock className="h-3 w-3" />
                      {formatElapsed(meeting.started_at)}
                    </span>
                    <span className="absolute inset-x-0 bottom-0 flex translate-y-full items-center justify-center gap-1.5 bg-black/70 py-2 text-xs font-semibold text-white backdrop-blur transition-transform duration-200 group-hover:translate-y-0">
                      Daawo hadda
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  {/* Stream meta */}
                  <div className="mt-3 flex gap-3">
                    <span className="relative shrink-0">
                      <Avatar name={meeting.teacher_name} live />
                    </span>
                    <div className="min-w-0 leading-tight">
                      <h3 className="truncate text-[15px] font-semibold text-ink group-hover:text-white">
                        {meeting.title}
                      </h3>
                      <p className="mt-0.5 truncate text-sm text-ink-2">{meeting.teacher_name}</p>
                      <span className="mt-1.5 inline-block rounded-md bg-surface-3 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                        {meeting.subject}
                      </span>
                    </div>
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

// Each subject gets its own stable thumbnail colour.
function thumbGradient(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const hue = Math.abs(h) % 360;
  return `linear-gradient(135deg, hsl(${hue} 55% 22%) 0%, hsl(${(hue + 40) % 360} 45% 12%) 60%, #0a0a0b 100%)`;
}

function Avatar({ name, live }: { name: string; live?: boolean }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      className={`flex h-9 w-9 items-center justify-center rounded-full bg-surface-3 text-[11px] font-semibold text-ink-2 ${
        live ? "border-2 border-live" : "border border-line-strong"
      }`}
    >
      {initials || "M"}
    </span>
  );
}
