"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Power,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  LogOut,
  Square,
  Save,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  Announcement,
  AppSettings,
  Meeting,
  Teacher,
} from "@/types/database";
import SupabaseSetupBanner from "@/components/SupabaseSetupBanner";
import Brand, { BrandMark } from "@/components/Brand";
import { NavLinks } from "@/components/SiteNav";
import { InstallButton } from "@/components/InstallPrompt";

export default function AdminDashboardPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");

  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  // Settings form
  const [appName, setAppName] = useState("Fasalka Live (CN251)");
  const [maintenanceMsg, setMaintenanceMsg] = useState("");
  const [maxMinutes, setMaxMinutes] = useState(60);
  const [newAdminPin, setNewAdminPin] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  // New Teacher form
  const [newTName, setNewTName] = useState("");
  const [newTSubject, setNewTSubject] = useState("");
  const [newTPin, setNewTPin] = useState("");

  // Edit Teacher state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editPin, setEditPin] = useState("");

  // New Announcement form
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");

  const loadAll = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabase();
    const [sRes, tRes, mRes, aRes] = await Promise.all([
      supabase.from("app_settings").select("*").eq("id", 1).single(),
      supabase.from("teachers").select("*").order("created_at", { ascending: true }),
      supabase
        .from("meetings")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(30),
      supabase
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);

    if (sRes.data) {
      setSettings(sRes.data);
      setAppName(sRes.data.app_name);
      setMaintenanceMsg(sRes.data.maintenance_message);
      setMaxMinutes(sRes.data.default_max_minutes);
      setNewAdminPin(sRes.data.admin_pin);
    }
    if (tRes.data) setTeachers(tRes.data);
    if (mRes.data) setMeetings(mRes.data);
    if (aRes.data) setAnnouncements(aRes.data);
  }, []);

  // Always require Admin PIN when opening or refreshing /admin

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError("");
    if (!isSupabaseConfigured) {
      setPinError("Supabase weli laguma xirin (.env.local).");
      return;
    }
    const supabase = getSupabase();
    const { data } = await supabase
      .from("app_settings")
      .select("admin_pin")
      .eq("id", 1)
      .single();

    const expectedPin = data?.admin_pin || "9999";
    if (pinInput.trim() === expectedPin) {
      sessionStorage.setItem("cn251_admin_auth", "true");
      window.dispatchEvent(new Event("cn251-role-change"));
      setAuthenticated(true);
      await loadAll();
    } else {
      setPinError("Admin PIN-ka waa khalad.");
    }
  };

  const toggleMaintenance = async () => {
    if (!settings || !isSupabaseConfigured) return;
    const supabase = getSupabase();
    const nextVal = !settings.is_maintenance;
    await supabase
      .from("app_settings")
      .update({ is_maintenance: nextVal, updated_at: new Date().toISOString() })
      .eq("id", 1);
    await loadAll();
  };

  const saveGeneralSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) return;
    setSavingSettings(true);
    const supabase = getSupabase();
    await supabase
      .from("app_settings")
      .update({
        app_name: appName.trim(),
        maintenance_message: maintenanceMsg.trim(),
        default_max_minutes: Number(maxMinutes) || 60,
        admin_pin: newAdminPin.trim() || "9999",
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1);
    setSavingSettings(false);
    await loadAll();
    alert("Isbeddelada waa la kaydiyay!");
  };

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTName.trim() || !newTSubject.trim() || !newTPin.trim()) return;
    const supabase = getSupabase();
    const { error } = await supabase.from("teachers").insert({
      name: newTName.trim(),
      subject: newTSubject.trim(),
      pin: newTPin.trim(),
      is_active: true,
    });
    if (error) {
      alert("Khalad: Waxaa laga yaabaa in PIN-kan hore loo isticmaalay.");
      return;
    }
    setNewTName("");
    setNewTSubject("");
    setNewTPin("");
    await loadAll();
  };

  const startEditTeacher = (t: Teacher) => {
    setEditingId(t.id);
    setEditName(t.name);
    setEditSubject(t.subject);
    setEditPin(t.pin);
  };

  const saveEditTeacher = async (id: string) => {
    const supabase = getSupabase();
    const { error } = await supabase
      .from("teachers")
      .update({
        name: editName.trim(),
        subject: editSubject.trim(),
        pin: editPin.trim(),
      })
      .eq("id", id);

    if (error) {
      alert("Khalad: PIN-ka waa inuu noqdaa mid gaar ah.");
      return;
    }
    setEditingId(null);
    await loadAll();
  };

  const toggleTeacherActive = async (t: Teacher) => {
    const supabase = getSupabase();
    await supabase
      .from("teachers")
      .update({ is_active: !t.is_active })
      .eq("id", t.id);
    await loadAll();
  };

  const deleteTeacher = async (id: string) => {
    if (!confirm("Ma hubtaa inaad tirtirto macalinkan?")) return;
    const supabase = getSupabase();
    await supabase.from("teachers").delete().eq("id", id);
    await loadAll();
  };

  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    const supabase = getSupabase();
    await supabase.from("announcements").insert({
      title: annTitle.trim(),
      message: annMessage.trim(),
      is_active: true,
    });
    setAnnTitle("");
    setAnnMessage("");
    await loadAll();
  };

  const toggleAnnouncement = async (a: Announcement) => {
    const supabase = getSupabase();
    await supabase
      .from("announcements")
      .update({ is_active: !a.is_active })
      .eq("id", a.id);
    await loadAll();
  };

  const deleteAnnouncement = async (id: string) => {
    const supabase = getSupabase();
    await supabase.from("announcements").delete().eq("id", id);
    await loadAll();
  };

  const forceEndMeeting = async (m: Meeting) => {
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
    await loadAll();
  };

  if (!authenticated) {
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
            <div className="mb-1 flex justify-center">
              <span className="chip">
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin
              </span>
            </div>
            <h1 className="mt-3 text-center text-xl font-semibold tracking-tight text-ink">
              Maamulka guud
            </h1>
            <p className="mx-auto mt-2 max-w-[280px] text-center text-sm text-ink-2">
              Geli Admin PIN-ka si aad u maamusho app-ka, macalimiinta iyo ogeysiisyada.
            </p>

            <form onSubmit={handleLogin} className="mt-7 space-y-4">
              <input
                type="password"
                inputMode="numeric"
                required
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="••••"
                className="field py-3 text-center font-mono text-lg tracking-[0.5em]"
              />
              {pinError && (
                <p className="rounded-lg border border-live/25 bg-live/[0.08] px-3 py-2 text-center text-xs text-[#ff8b82]">
                  {pinError}
                </p>
              )}
              <button type="submit" className="btn btn-primary w-full py-3">
                Fur maamulka
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const liveMeetings = meetings.filter((m) => m.is_live);
  const smallField = "field py-1.5 px-2.5";

  return (
    <div className="min-h-screen bg-canvas pb-20 text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Brand name={settings?.app_name || "Fasalka Live"} sub="Admin" />

          <div className="flex items-center gap-2">
            <NavLinks exclude={["/admin"]} />
            <InstallButton />
            <button
              onClick={toggleMaintenance}
              className={`btn btn-sm ${
                settings?.is_maintenance
                  ? "bg-warn text-black hover:bg-[#f0b155]"
                  : "btn-secondary"
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {settings?.is_maintenance ? "Fur app-ka" : "Xir app-ka (update)"}
              </span>
              <span className="sm:hidden">{settings?.is_maintenance ? "Fur" : "Xir"}</span>
            </button>

            <button
              onClick={() => {
                sessionStorage.removeItem("cn251_admin_auth");
                window.dispatchEvent(new Event("cn251-role-change"));
                setAuthenticated(false);
              }}
              className="btn btn-ghost btn-sm"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ka bax</span>
            </button>
          </div>
        </div>
      </header>

      {settings?.is_maintenance && (
        <div className="border-b border-warn/25 bg-warn/[0.07]">
          <div className="mx-auto max-w-6xl px-4 py-2.5 text-xs text-warn sm:px-6">
            App-ka hadda waa xiran yahay — ardayda iyo macalimiintu waxay arkayaan shaashadda dayactirka.
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
        <div className="animate-fade-up mb-2">
          <p className="eyebrow mb-2">Control center</p>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Maamulka guud</h1>
        </div>

        {/* Overview */}
        <section className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-4 [&>*]:bg-surface">
          <Overview label="Live hadda" value={liveMeetings.length} live={liveMeetings.length > 0} />
          <Overview label="Macalimiin" value={teachers.length} />
          <Overview label="Ogeysiisyo" value={announcements.length} />
          <Overview label="Casharo (30 dambe)" value={meetings.length} />
        </section>

        {/* 1. LIVE NOW */}
        <Panel title="Hadda socda" meta={`${liveMeetings.length}`}>
          {liveMeetings.length === 0 ? (
            <p className="px-6 py-8 text-sm text-ink-2">Hadda cashar live ah ma socdo.</p>
          ) : (
            <ul className="divide-y divide-line">
              {liveMeetings.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-4 px-6 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="live-dot shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{m.title}</p>
                      <p className="text-xs text-ink-3">
                        {m.teacher_name} · <span className="font-mono">{m.current_viewers}</span> arday
                      </p>
                    </div>
                  </div>
                  <button onClick={() => forceEndMeeting(m)} className="btn btn-danger-soft btn-sm">
                    <Square className="h-3 w-3" />
                    Xir
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* 2. SETTINGS */}
        <Panel title="Dejinta app-ka" meta="Magaca, waqtiga live-ka & PIN">
          <form onSubmit={saveGeneralSettings} className="grid gap-5 p-6 sm:grid-cols-2">
            <div>
              <label className="label">Magaca app-ka</label>
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label className="label">Waqtiga ugu badan ee live-ka (daqiiqo)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={maxMinutes}
                onChange={(e) => setMaxMinutes(Number(e.target.value))}
                className="field font-mono"
              />
            </div>

            <div>
              <label className="label">Fariinta dayactirka</label>
              <input
                type="text"
                value={maintenanceMsg}
                onChange={(e) => setMaintenanceMsg(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label className="label">Admin PIN</label>
              <input
                type="text"
                value={newAdminPin}
                onChange={(e) => setNewAdminPin(e.target.value)}
                className="field font-mono tracking-widest"
              />
            </div>

            <div className="flex justify-end border-t border-line pt-5 sm:col-span-2">
              <button type="submit" disabled={savingSettings} className="btn btn-primary">
                <Save className="h-4 w-4" />
                {savingSettings ? "Waa la kaydinayaa…" : "Kaydi isbeddelada"}
              </button>
            </div>
          </form>
        </Panel>

        {/* 3. TEACHERS */}
        <Panel title="Macalimiinta" meta={`${teachers.length}`}>
          <form
            onSubmit={handleAddTeacher}
            className="grid gap-3 border-b border-line bg-canvas/40 p-6 sm:grid-cols-[1fr_1fr_0.8fr_auto]"
          >
            <input
              type="text"
              required
              value={newTName}
              onChange={(e) => setNewTName(e.target.value)}
              placeholder="Magaca macalinka"
              className="field"
            />
            <input
              type="text"
              required
              value={newTSubject}
              onChange={(e) => setNewTSubject(e.target.value)}
              placeholder="Maadada"
              className="field"
            />
            <input
              type="text"
              required
              value={newTPin}
              onChange={(e) => setNewTPin(e.target.value)}
              placeholder="PIN gaar ah"
              className="field font-mono"
            />
            <button type="submit" className="btn btn-primary">
              <Plus className="h-4 w-4" />
              Ku dar
            </button>
          </form>

          {/* Phone: stacked teacher rows */}
          <ul className="divide-y divide-line md:hidden">
            {teachers.map((t) => (
              <li key={t.id} className="px-5 py-4">
                {editingId === t.id ? (
                  <div className="space-y-2.5">
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Magaca" className="field" />
                    <input value={editSubject} onChange={(e) => setEditSubject(e.target.value)} placeholder="Maadada" className="field" />
                    <input value={editPin} onChange={(e) => setEditPin(e.target.value)} placeholder="PIN" className="field font-mono" />
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button onClick={() => setEditingId(null)} className="btn btn-secondary btn-sm">
                        <X className="h-3.5 w-3.5" /> Jooji
                      </button>
                      <button onClick={() => saveEditTeacher(t.id)} className="btn btn-primary btn-sm">
                        <Check className="h-3.5 w-3.5" /> Kaydi
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{t.name}</p>
                      <p className="truncate text-xs text-ink-3">{t.subject}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="rounded-md border border-line-strong bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink-2">
                          PIN {t.pin}
                        </span>
                        <button
                          onClick={() => toggleTeacherActive(t)}
                          className={`chip cursor-pointer py-0.5 ${t.is_active ? "text-ok" : "text-ink-3"}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${t.is_active ? "bg-ok" : "bg-ink-3"}`} />
                          {t.is_active ? "Shaqaynaya" : "Xiran"}
                        </button>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button onClick={() => startEditTeacher(t)} className="icon-btn" title="Wax ka beddel">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button onClick={() => deleteTeacher(t.id)} className="icon-btn hover:text-[#ff8b82]" title="Ka saar">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-6 py-3 font-medium">Magaca</th>
                  <th className="px-6 py-3 font-medium">Maadada</th>
                  <th className="px-6 py-3 font-medium">PIN</th>
                  <th className="px-6 py-3 font-medium">Xaalad</th>
                  <th className="px-6 py-3 text-right font-medium">
                    <span className="sr-only">Tallaabo</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {teachers.map((t) => (
                  <tr key={t.id} className="transition-colors hover:bg-surface-2">
                    <td className="px-6 py-3">
                      {editingId === t.id ? (
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className={smallField}
                        />
                      ) : (
                        <span className="font-medium text-ink">{t.name}</span>
                      )}
                    </td>
                    <td className="px-6 py-3 text-ink-2">
                      {editingId === t.id ? (
                        <input
                          value={editSubject}
                          onChange={(e) => setEditSubject(e.target.value)}
                          className={smallField}
                        />
                      ) : (
                        t.subject
                      )}
                    </td>
                    <td className="px-6 py-3 font-mono text-ink-2">
                      {editingId === t.id ? (
                        <input
                          value={editPin}
                          onChange={(e) => setEditPin(e.target.value)}
                          className={`${smallField} w-24 font-mono`}
                        />
                      ) : (
                        t.pin
                      )}
                    </td>
                    <td className="px-6 py-3">
                      <button
                        onClick={() => toggleTeacherActive(t)}
                        className={`chip cursor-pointer py-0.5 transition-colors hover:border-[#3a3a41] ${
                          t.is_active ? "text-ok" : "text-ink-3"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${t.is_active ? "bg-ok" : "bg-ink-3"}`} />
                        {t.is_active ? "Shaqaynaya" : "Xiran"}
                      </button>
                    </td>
                    <td className="px-6 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {editingId === t.id ? (
                          <>
                            <button
                              onClick={() => saveEditTeacher(t.id)}
                              className="icon-btn text-ok"
                              title="Kaydi"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="icon-btn"
                              title="Jooji"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => startEditTeacher(t)}
                              className="icon-btn"
                              title="Wax ka beddel"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => deleteTeacher(t.id)}
                              className="icon-btn hover:text-[#ff8b82]"
                              title="Ka saar"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        {/* 4. ANNOUNCEMENTS */}
        <Panel title="Ogeysiisyada" meta="Fasax, imtixaan, iwm">
          <form onSubmit={handleAddAnnouncement} className="space-y-3 border-b border-line bg-canvas/40 p-6">
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Cinwaanka — tusaale: Fasaxa midterm-ka"
              className="field"
            />
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                required
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="Faahfaahinta ogeysiiska"
                className="field flex-1"
              />
              <button type="submit" className="btn btn-primary">
                <Plus className="h-4 w-4" />
                Daabac
              </button>
            </div>
          </form>

          {announcements.length === 0 ? (
            <p className="px-6 py-8 text-sm text-ink-2">Weli ogeysiis lama qorin.</p>
          ) : (
            <ul className="divide-y divide-line">
              {announcements.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-4 px-6 py-4">
                  <div className="min-w-0">
                    <h3 className={`text-sm font-medium ${a.is_active ? "text-ink" : "text-ink-3"}`}>{a.title}</h3>
                    <p className="mt-0.5 text-xs text-ink-3">{a.message}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => toggleAnnouncement(a)}
                      className={`chip cursor-pointer py-0.5 transition-colors hover:border-[#3a3a41] ${
                        a.is_active ? "text-ok" : "text-ink-3"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${a.is_active ? "bg-ok" : "bg-ink-3"}`} />
                      {a.is_active ? "Muuqda" : "Qarsoon"}
                    </button>
                    <button
                      onClick={() => deleteAnnouncement(a.id)}
                      className="icon-btn hover:text-[#ff8b82]"
                      title="Tirtir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </main>
    </div>
  );
}

function Panel({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card overflow-hidden animate-fade-up">
      <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
        {meta && <span className="truncate text-xs text-ink-3">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

function Overview({ label, value, live }: { label: string; value: number; live?: boolean }) {
  return (
    <div className="p-5">
      <p className="flex items-center gap-1.5 text-xs text-ink-3">
        {live && <span className="live-dot" />}
        {label}
      </p>
      <p className="mt-2 font-mono text-2xl font-medium tracking-tight text-ink">{value}</p>
    </div>
  );
}
