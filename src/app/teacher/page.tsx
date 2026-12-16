"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Clock,
  Users,
  Play,
  LogOut,
  ArrowRight,
  ArrowLeft,
  Square,
  Layers,
  KeyRound,
} from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { AppSettings, Meeting, Teacher } from "@/types/database";
import MaintenanceScreen from "@/components/MaintenanceScreen";
import SupabaseSetupBanner from "@/components/SupabaseSetupBanner";
import Brand, { BrandMark } from "@/components/Brand";
import { NavLinks } from "@/components/SiteNav";
import { InstallButton } from "@/components/InstallPrompt";

export default function TeacherPortalPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [verifying, setVerifying] = useState(false);

  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [lessonTitle, setLessonTitle] = useState("");
  const [starting, setStarting] = useState(false);

  const loadTeacherData = useCallback(async (teacherId: string) => {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabase();
    const [tRes, mRes, sRes] = await Promise.all([
      supabase.from("teachers").select("*").eq("id", teacherId).single(),
      supabase
        .from("meetings")
        .select("*")
        .eq("teacher_id", teacherId)
        .order("started_at", { ascending: false }),
      supabase.from("app_settings").select("*").eq("id", 1).single(),
    ]);

    if (sRes.data) setSettings(sRes.data);
    if (tRes.data && tRes.data.is_active) {
      setTeacher(tRes.data);
      setLessonTitle(`Dib u Eegis: ${tRes.data.subject}`);
    } else {
      sessionStorage.removeItem("cn251_teacher_id");
      sessionStorage.removeItem("cn251_teacher_name");
      setTeacher(null);
    }
    if (mRes.data) setMeetings(mRes.data);
  }, []);

  useEffect(() => {
    const checkInitial = async () => {
      if (!isSupabaseConfigured) return;
      const supabase = getSupabase();
      const { data: sData } = await supabase
        .from("app_settings")
        .select("*")
        .eq("id", 1)
        .single();
      if (sData) setSettings(sData);
    };
    checkInitial();
  }, []);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError("");
    if (!isSupabaseConfigured) {
      setPinError("Supabase weli laguma xirin (.env.local).");
      return;
    }

    setVerifying(true);
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("teachers")
      .select("*")
      .eq("pin", pin.trim())
      .eq("is_active", true)
      .single();

    setVerifying(false);

    if (error || !data) {
      setPinError("PIN-ka aad gelisay waa khalad ama akoonka waa la xiray.");
      return;
    }

    sessionStorage.setItem("cn251_teacher_id", data.id);
    sessionStorage.setItem("cn251_teacher_name", data.name);
    window.dispatchEvent(new Event("cn251-role-change"));
    setTeacher(data);
    setLessonTitle(`Dib u Eegis: ${data.subject}`);
    await loadTeacherData(data.id);
  };

  const handleStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacher || !isSupabaseConfigured) return;
    setStarting(true);

    const supabase = getSupabase();
    const maxMins = settings?.default_max_minutes || 60;

    const { data, error } = await supabase
      .from("meetings")
      .insert({
        teacher_id: teacher.id,
        teacher_name: teacher.name,
        subject: teacher.subject,
        title: lessonTitle.trim() || `Casharka ${teacher.subject}`,
        is_live: true,
        max_duration_minutes: maxMins,
        current_viewers: 0,
        peak_viewers: 0,
      })
      .select()
      .single();

    setStarting(false);

    if (error || !data) {
      alert("Khalad ayaa dhacay markii la bilaabayay Live-ka.");
      return;
    }

    router.push(`/room/${data.id}`);
  };

  const handleEndLive = async (m: Meeting) => {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabase();
    const mins = Math.max(
      1,
      Math.round((Date.now() - new Date(m.started_at).getTime()) / 60000)
    );
    await supabase
      .from("meetings")
      .update({
        is_live: false,
        ended_at: new Date().toISOString(),
        duration_minutes: mins,
        current_viewers: 0,
      })
      .eq("id", m.id);
    if (teacher) await loadTeacherData(teacher.id);
  };

  const handleLogout = () => {
    sessionStorage.removeItem("cn251_teacher_id");
    sessionStorage.removeItem("cn251_teacher_name");
    window.dispatchEvent(new Event("cn251-role-change"));
    setTeacher(null);
    setPin("");
  };

  if (settings?.is_maintenance) {
    return (
      <MaintenanceScreen
        appName={settings.app_name}
        message={settings.maintenance_message}
      />
    );
  }

  // PIN Gate
  if (!teacher) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4">
        <div className="grid-backdrop pointer-events-none absolute inset-0" />
        <Link href="/" className="btn btn-ghost btn-sm absolute left-4 top-4 sm:left-6 sm:top-6">
          <ArrowLeft className="h-3.5 w-3.5" />
          Bogga hore
        </Link>
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <InstallButton />
        </div>
        <div className="animate-fade-up relative w-full max-w-[380px]">
          <BrandMark size={40} className="mx-auto mb-8" />
          {!isSupabaseConfigured && <SupabaseSetupBanner />}
          <div className="card p-7 sm:p-8">
            <h1 className="text-center text-xl font-semibold tracking-tight text-ink">
              Qaybta Macalimiinta
            </h1>
            <p className="mx-auto mt-2 max-w-[280px] text-center text-sm text-ink-2">
              Geli PIN-kaaga si aad u furto dashboard-kaaga oo aad u bilowdo cashar live ah.
            </p>

            <form onSubmit={handlePinSubmit} className="mt-7 space-y-4">
              <div>
                <label className="label flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-ink-3" />
                  PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                  className="field py-3 text-center font-mono text-lg tracking-[0.5em]"
                />
              </div>

              {pinError && (
                <p className="rounded-lg border border-live/25 bg-live/[0.08] px-3 py-2 text-center text-xs text-[#ff8b82]">
                  {pinError}
                </p>
              )}

              <button type="submit" disabled={verifying} className="btn btn-primary w-full py-3">
                {verifying ? "Waa la hubinayaa…" : "Gal dashboard-ka"}
                {!verifying && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const activeLive = meetings.find((m) => m.is_live);
  const totalMinutes = meetings.reduce(
    (sum, m) => sum + (m.duration_minutes || 0),
    0
  );
  const maxViewersEver = meetings.reduce(
    (max, m) => Math.max(max, m.peak_viewers || 0),
    0
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Brand name={settings?.app_name || "Fasalka Live"} sub="Macalin" />

          <div className="flex items-center gap-2 sm:gap-3">
            <NavLinks exclude={["/teacher"]} />
            <InstallButton />
            <div className="hidden text-right leading-tight lg:block">
              <p className="text-sm font-medium text-ink">{teacher.name}</p>
              <p className="text-xs text-ink-3">{teacher.subject}</p>
            </div>
            <button onClick={handleLogout} className="btn btn-secondary btn-sm">
              <LogOut className="h-3.5 w-3.5" />
              Ka bax
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
        <div className="animate-fade-up">
          <p className="eyebrow mb-2">Dashboard</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Ku soo dhawoow, {teacher.name.split(" ")[0]}
          </h1>
        </div>

        {/* Start Live Meeting */}
        <section className="card overflow-hidden animate-fade-up [animation-delay:60ms]">
          {activeLive ? (
            <div className="flex flex-col justify-between gap-5 p-6 sm:flex-row sm:items-center">
              <div>
                <span className="live-badge mb-3">
                  <span className="live-dot" />
                  Live-kaagu wuu furan yahay
                </span>
                <h2 className="text-lg font-semibold tracking-tight text-ink">{activeLive.title}</h2>
                <p className="mt-1 text-sm text-ink-2">
                  <span className="font-mono text-ink">{activeLive.current_viewers}</span> arday ayaa hadda daawanaya
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => handleEndLive(activeLive)} className="btn btn-danger-soft">
                  <Square className="h-3.5 w-3.5" />
                  Xir
                </button>
                <button onClick={() => router.push(`/room/${activeLive.id}`)} className="btn btn-primary">
                  Ku noqo live-ka
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleStartLive}>
              <div className="p-6">
                <h2 className="text-base font-semibold tracking-tight text-ink">Bilow cashar live ah</h2>
                <p className="mt-1 max-w-xl text-sm text-ink-2">
                  Ardayda oo dhan ayaa isla markiiba ka arkaya bogga hore. Waqtiga ugu badan:{" "}
                  <span className="font-mono text-ink">{settings?.default_max_minutes || 60}</span> daqiiqo.
                </p>

                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <input
                    type="text"
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="Cinwaanka casharka — tusaale: Cutubka 3aad, dib u eegis"
                    className="field flex-1 py-3"
                  />
                  <button type="submit" disabled={starting} className="btn btn-primary px-6 py-3">
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {starting ? "Waa la furayaa…" : "Bilow live"}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line bg-canvas/40 px-6 py-3 text-xs text-ink-3">
                <span>Screen share ilaa 4K</span>
                <span>Chat & gacan taag</span>
                <span>Waqti xaddidan oo la kordhin karo</span>
              </div>
            </form>
          )}
        </section>

        {/* Stats */}
        <section className="grid grid-cols-1 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0 animate-fade-up [animation-delay:120ms]">
          <StatCell icon={<Layers className="h-4 w-4" />} label="Wadarta casharada" value={meetings.length} />
          <StatCell icon={<Clock className="h-4 w-4" />} label="Wadarta daqiiqadaha" value={totalMinutes} unit="daq" />
          <StatCell icon={<Users className="h-4 w-4" />} label="Ardayda ugu badnayd" value={maxViewersEver} />
        </section>

        {/* Session History */}
        <section className="card overflow-hidden animate-fade-up [animation-delay:180ms]">
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">Taariikhda casharada</h2>
            <span className="text-xs text-ink-3">{meetings.length} wadar</span>
          </div>

          {meetings.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-ink-2">
              Weli cashar live ah maadan bilaabin.
            </div>
          ) : (
            <>
            {/* Phone: stacked rows */}
            <ul className="divide-y divide-line md:hidden">
              {meetings.map((m) => (
                <li key={m.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium text-ink">{m.title}</p>
                    {m.is_live ? (
                      <span className="live-badge shrink-0">
                        <span className="live-dot" />
                        Live
                      </span>
                    ) : (
                      <span className="chip shrink-0 py-0.5">Dhammaaday</span>
                    )}
                  </div>
                  <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
                    <span>
                      {new Date(m.started_at).toLocaleString("so-SO", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                    <span>
                      <span className="font-mono text-ink-2">{m.duration_minutes}</span> daq
                    </span>
                    <span>
                      <span className="font-mono text-ink-2">{m.is_live ? m.current_viewers : m.peak_viewers}</span> arday
                    </span>
                  </p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="table-head">
                  <tr>
                    <th className="px-6 py-3 font-medium">Taariikh</th>
                    <th className="px-6 py-3 font-medium">Casharka</th>
                    <th className="px-6 py-3 font-medium">Mudada</th>
                    <th className="px-6 py-3 font-medium">Arday</th>
                    <th className="px-6 py-3 font-medium">Xaalad</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {meetings.map((m) => (
                    <tr key={m.id} className="transition-colors hover:bg-surface-2">
                      <td className="whitespace-nowrap px-6 py-3.5 text-ink-2">
                        {new Date(m.started_at).toLocaleString("so-SO", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-ink">{m.title}</td>
                      <td className="whitespace-nowrap px-6 py-3.5 font-mono text-ink-2">
                        {m.duration_minutes}
                        <span className="ml-1 font-sans text-ink-3">daq</span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 font-mono text-ink-2">
                        {m.is_live ? m.current_viewers : m.peak_viewers}
                      </td>
                      <td className="px-6 py-3.5">
                        {m.is_live ? (
                          <span className="live-badge">
                            <span className="live-dot" />
                            Live
                          </span>
                        ) : (
                          <span className="chip py-0.5">Dhammaaday</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function StatCell({
  icon,
  label,
  value,
  unit,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  unit?: string;
}) {
  return (
    <div className="p-5">
      <p className="flex items-center gap-2 text-xs text-ink-3">
        {icon}
        {label}
      </p>
      <p className="mt-2 font-mono text-2xl font-medium tracking-tight text-ink">
        {value}
        {unit && <span className="ml-1.5 font-sans text-sm text-ink-3">{unit}</span>}
      </p>
    </div>
  );
}
