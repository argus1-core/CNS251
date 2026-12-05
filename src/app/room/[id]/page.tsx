"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  MessageSquare,
  Users,
  Maximize2,
  Minimize2,
  Hand,
  Send,
  Clock,
  AlertTriangle,
  Plus,
  MonitorPlay,
  ArrowLeft,
  ArrowRight,
  X,
} from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { Meeting } from "@/types/database";
import { BrandMark } from "@/components/Brand";

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

interface ChatMsg {
  id: string;
  sender: string;
  role: "teacher" | "student";
  text: string;
  time: string;
}

interface Participant {
  peerId: string;
  name: string;
  role: "teacher" | "student";
  handRaised?: boolean;
}

export default function LiveRoomPage() {
  const params = useParams();
  const router = useRouter();
  const meetingId = params.id as string;

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [loading, setLoading] = useState(true);
  const [isHost, setIsHost] = useState(false);
  const [userName, setUserName] = useState("");
  const [joined, setJoined] = useState(false);
  const [nameInput, setNameInput] = useState("");

  // Media States
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Room UI States
  const [showChat, setShowChat] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [showSelfPreview, setShowSelfPreview] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);

  // Timer & Call Time Off States
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [maxMinutes, setMaxMinutes] = useState(60);
  const [timeExceeded, setTimeExceeded] = useState(false);
  const [timeOffCountdown, setTimeOffCountdown] = useState<number | null>(null);

  // Refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mainVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteAudioStreamRef = useRef<MediaStream | null>(null);

  const peerIdRef = useRef<string>(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  );
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabase>["channel"]> | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localCamStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const localMicStreamRef = useRef<MediaStream | null>(null);
  const peakViewersRef = useRef<number>(0);

  // 1. Load meeting info and verify host/student role
  useEffect(() => {
    const loadMeeting = async () => {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }
      const supabase = getSupabase();
      const { data } = await supabase
        .from("meetings")
        .select("*")
        .eq("id", meetingId)
        .single();

      if (data) {
        setMeeting(data);
        setMaxMinutes(data.max_duration_minutes || 60);
        peakViewersRef.current = data.peak_viewers || 0;

        // Check if this browser is logged in as this teacher
        const savedTeacherId = sessionStorage.getItem("cn251_teacher_id");
        const savedTeacherName = sessionStorage.getItem("cn251_teacher_name");
        if (savedTeacherId && savedTeacherId === data.teacher_id) {
          setIsHost(true);
          setUserName(savedTeacherName || data.teacher_name);
          setJoined(true);
        } else {
          const savedStudent = localStorage.getItem("cn251_student_name") || "";
          setNameInput(savedStudent);
        }
      }
      setLoading(false);
    };

    loadMeeting();
  }, [meetingId]);

  // 2. Subscribe to meeting updates (e.g. if ended or extended)
  useEffect(() => {
    if (!isSupabaseConfigured || !meetingId) return;
    const supabase = getSupabase();
    const sub = supabase
      .channel(`meeting-meta-${meetingId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "meetings",
          filter: `id=eq.${meetingId}`,
        },
        (payload) => {
          const updated = payload.new as Meeting;
          setMeeting(updated);
          setMaxMinutes(updated.max_duration_minutes);
          if (!updated.is_live) {
            alert("Casharkii Live-ka ahaa wuu dhammaaday.");
            router.push(isHost ? "/teacher" : "/");
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(sub);
    };
  }, [meetingId, isHost, router]);

  // 3. Helper to end meeting (Host)
  const endMeeting = useCallback(async () => {
    // Stop all local media
    localCamStreamRef.current?.getTracks().forEach((t) => t.stop());
    localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
    localMicStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcsRef.current.forEach((pc) => pc.close());
    pcsRef.current.clear();

    if (isHost && isSupabaseConfigured && meeting) {
      const supabase = getSupabase();
      const mins = Math.max(
        1,
        Math.round(
          (Date.now() - new Date(meeting.started_at).getTime()) / 60000
        )
      );
      await supabase
        .from("meetings")
        .update({
          is_live: false,
          ended_at: new Date().toISOString(),
          duration_minutes: mins,
          current_viewers: 0,
        })
        .eq("id", meetingId);
    }

    router.push(isHost ? "/teacher" : "/");
  }, [isHost, meeting, meetingId, router]);

  // 4. Live Timer & "Call Time Off" enforcement for Host
  useEffect(() => {
    if (!meeting || !meeting.is_live) return;

    const interval = setInterval(() => {
      const secs = Math.max(
        0,
        Math.floor((Date.now() - new Date(meeting.started_at).getTime()) / 1000)
      );
      setElapsedSeconds(secs);

      if (isHost && secs >= maxMinutes * 60) {
        if (!timeExceeded) {
          setTimeExceeded(true);
          setTimeOffCountdown(60); // 60 seconds grace period before Call Time Off
          // Gentle beep alert
          try {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            osc.frequency.value = 580;
            osc.connect(ctx.destination);
            osc.start();
            setTimeout(() => osc.stop(), 350);
          } catch {
            // Ignore audio context restriction
          }
        }
      } else {
        setTimeExceeded(false);
        setTimeOffCountdown(null);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [meeting, maxMinutes, isHost, timeExceeded]);

  // Countdown for Call Time Off
  useEffect(() => {
    if (timeOffCountdown === null) return;
    if (timeOffCountdown <= 0) {
      endMeeting();
      return;
    }
    const timer = setTimeout(() => {
      setTimeOffCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [timeOffCountdown, endMeeting]);

  const extendTime = async (extraMinutes: number) => {
    const newMax = maxMinutes + extraMinutes;
    setMaxMinutes(newMax);
    setTimeExceeded(false);
    setTimeOffCountdown(null);
    if (isSupabaseConfigured) {
      const supabase = getSupabase();
      await supabase
        .from("meetings")
        .update({ max_duration_minutes: newMax })
        .eq("id", meetingId);
    }
  };

  // 5. Attach active streams to Host's local video elements
  const syncHostTracksToPeer = useCallback((pc: RTCPeerConnection) => {
    // Remove old senders
    pc.getSenders().forEach((sender) => {
      try {
        pc.removeTrack(sender);
      } catch {
        // ignore
      }
    });

    // Prefer 4K screen share as primary video track
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((track) => {
        if (track.kind === "video") {
          track.contentHint = "detail";
        }
        const sender = pc.addTrack(track, localScreenStreamRef.current!);
        if (track.kind === "video") {
          const params = sender.getParameters();
          if (!params.encodings) params.encodings = [{}];
          params.encodings[0].maxBitrate = 10_000_000; // 10 Mbps for crisp 4K
          sender.setParameters(params).catch(() => {});
        }
      });
    } else if (localCamStreamRef.current) {
      localCamStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localCamStreamRef.current!);
      });
    }

    // Add Mic if active and not already added
    if (localMicStreamRef.current) {
      localMicStreamRef.current.getAudioTracks().forEach((track) => {
        pc.addTrack(track, localMicStreamRef.current!);
      });
    }
  }, []);

  const renegotiateAllPeers = useCallback(async () => {
    if (!channelRef.current) return;
    for (const [remotePeerId, pc] of pcsRef.current.entries()) {
      syncHostTracksToPeer(pc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      channelRef.current.send({
        type: "broadcast",
        event: "webrtc-signal",
        payload: {
          type: "offer",
          to: remotePeerId,
          from: "host",
          sdp: offer,
        },
      });
    }
  }, [syncHostTracksToPeer]);

  // 6. Initialize Supabase Realtime Signaling & Presence
  useEffect(() => {
    if (!joined || !isSupabaseConfigured || !meetingId) return;

    const supabase = getSupabase();
    const myPeerId = isHost ? "host" : peerIdRef.current;

    const channel = supabase.channel(`room-${meetingId}`, {
      config: {
        presence: { key: myPeerId },
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

    const createPeerConnection = (targetId: string) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          channel.send({
            type: "broadcast",
            event: "webrtc-signal",
            payload: {
              type: "ice-candidate",
              to: targetId,
              from: myPeerId,
              candidate: event.candidate,
            },
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;

        if (!isHost) {
          // Student receives teacher's 4K screen or camera
          if (event.track.kind === "video" && mainVideoRef.current) {
            mainVideoRef.current.srcObject = stream || new MediaStream([event.track]);
            mainVideoRef.current.play().catch(() => {});
            setHasRemoteVideo(true);
          }
          if (event.track.kind === "audio") {
            if (!remoteAudioStreamRef.current) {
              remoteAudioStreamRef.current = new MediaStream();
            }
            // Remove ended audio tracks before adding new one
            remoteAudioStreamRef.current.getAudioTracks().forEach((t) => {
              if (t.readyState === "ended" || t.id === event.track.id) {
                remoteAudioStreamRef.current?.removeTrack(t);
              }
            });
            remoteAudioStreamRef.current.addTrack(event.track);
            if (remoteAudioRef.current) {
              remoteAudioRef.current.srcObject = remoteAudioStreamRef.current;
              remoteAudioRef.current.muted = false;
              remoteAudioRef.current.volume = 1;
              remoteAudioRef.current
                .play()
                .then(() => setAudioBlocked(false))
                .catch(() => setAudioBlocked(true));
            }
          }
        } else {
          // Teacher receives student mic audio
          if (event.track.kind === "audio") {
            const audioEl = new Audio();
            audioEl.srcObject = stream || new MediaStream([event.track]);
            audioEl.autoplay = true;
            audioEl.play().catch(() => {});
          }
        }
      };

      pcsRef.current.set(targetId, pc);
      return pc;
    };

    channel.on("broadcast", { event: "webrtc-signal" }, async ({ payload }) => {
      if (payload.to !== myPeerId && payload.to !== "all") return;

      if (payload.type === "student-join" && isHost) {
        let pc = pcsRef.current.get(payload.from);
        if (!pc) pc = createPeerConnection(payload.from);
        syncHostTracksToPeer(pc);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        channel.send({
          type: "broadcast",
          event: "webrtc-signal",
          payload: {
            type: "offer",
            to: payload.from,
            from: "host",
            sdp: offer,
          },
        });
      } else if (payload.type === "offer") {
        const fromId = payload.from as string;
        let pc = pcsRef.current.get(fromId);
        if (!pc) pc = createPeerConnection(fromId);
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        if (!isHost && localMicStreamRef.current) {
          localMicStreamRef.current.getAudioTracks().forEach((t) => {
            const alreadyAdded = pc!
              .getSenders()
              .some((s) => s.track?.id === t.id);
            if (!alreadyAdded) pc!.addTrack(t, localMicStreamRef.current!);
          });
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        channel.send({
          type: "broadcast",
          event: "webrtc-signal",
          payload: {
            type: "answer",
            to: fromId,
            from: myPeerId,
            sdp: answer,
          },
        });
      } else if (payload.type === "answer") {
        const pc = pcsRef.current.get(payload.from);
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        }
      } else if (payload.type === "ice-candidate") {
        const pc = pcsRef.current.get(payload.from);
        if (pc && payload.candidate) {
          await pc
            .addIceCandidate(new RTCIceCandidate(payload.candidate))
            .catch(() => {});
        }
      }
    });

    channel.on("broadcast", { event: "chat-message" }, ({ payload }) => {
      setMessages((prev) => [...prev, payload as ChatMsg]);
    });

    channel.on("presence", { event: "sync" }, async () => {
      const state = channel.presenceState();
      const list: Participant[] = [];
      Object.entries(state).forEach(([key, presences]) => {
        const p = presences[0] as unknown as Participant;
        if (p) list.push({ ...p, peerId: key });
      });
      setParticipants(list);

      // Host updates viewer count in Supabase
      if (isHost) {
        const studentCount = list.filter((p) => p.role === "student").length;
        if (studentCount > peakViewersRef.current) {
          peakViewersRef.current = studentCount;
        }
        await supabase
          .from("meetings")
          .update({
            current_viewers: studentCount,
            peak_viewers: peakViewersRef.current,
          })
          .eq("id", meetingId);
      }
    });

    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel.track({
          name: userName,
          role: isHost ? "teacher" : "student",
          handRaised: false,
        });

        if (!isHost) {
          channel.send({
            type: "broadcast",
            event: "webrtc-signal",
            payload: {
              type: "student-join",
              to: "host",
              from: myPeerId,
            },
          });
        }
      }
    });

    return () => {
      pcsRef.current.forEach((pc) => pc.close());
      pcsRef.current.clear();
      supabase.removeChannel(channel);
    };
  }, [joined, isHost, meetingId, userName, syncHostTracksToPeer]);

  // 7. Sync local video elements whenever screenOn, camOn, or showSelfPreview changes
  useEffect(() => {
    if (!isHost) return;
    if (mainVideoRef.current) {
      const shouldShowMain = (screenOn && showSelfPreview) || (!screenOn && camOn);
      const primary = shouldShowMain
        ? localScreenStreamRef.current || localCamStreamRef.current
        : null;
      if (mainVideoRef.current.srcObject !== primary) {
        mainVideoRef.current.srcObject = primary;
      }
      if (primary) {
        mainVideoRef.current.play().catch(() => {});
      }
    }
    if (pipVideoRef.current && screenOn && camOn && localCamStreamRef.current) {
      if (pipVideoRef.current.srcObject !== localCamStreamRef.current) {
        pipVideoRef.current.srcObject = localCamStreamRef.current;
      }
      pipVideoRef.current.play().catch(() => {});
    }
  }, [isHost, screenOn, camOn, showSelfPreview]);

  // 8. Media Controls
  const toggleMic = async () => {
    setMediaError(null);
    if (!micOn) {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError("Browser-kan ma taageero makarafoonka. Fadlan ku fur Google Chrome ama Edge.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        localMicStreamRef.current = stream;
        setMicOn(true);
        if (isHost) {
          await renegotiateAllPeers();
        } else {
          const pc = pcsRef.current.get("host");
          if (pc && channelRef.current) {
            stream.getAudioTracks().forEach((t) => pc.addTrack(t, stream));
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            channelRef.current.send({
              type: "broadcast",
              event: "webrtc-signal",
              payload: {
                type: "offer",
                to: "host",
                from: peerIdRef.current,
                sdp: offer,
              },
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        setMediaError(
          msg.includes("Permission") || msg.includes("NotAllowed")
            ? "Fadlan oggolow makarafoonka (Microphone permission) geeska sare ee browser-ka."
            : "Makarafoon lama helin ama browser-kan ma oggola. Ku fur Chrome/Edge."
        );
      }
    } else {
      localMicStreamRef.current?.getTracks().forEach((t) => t.stop());
      localMicStreamRef.current = null;
      setMicOn(false);
      if (isHost) await renegotiateAllPeers();
    }
  };

  const toggleCamera = async () => {
    if (!isHost) return;
    setMediaError(null);
    if (!camOn) {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError("Browser-kan ma taageero kamaradda. Fadlan ku fur Google Chrome ama Edge.");
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
        localCamStreamRef.current = stream;
        setCamOn(true);
        await renegotiateAllPeers();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        setMediaError(
          msg.includes("Permission") || msg.includes("NotAllowed")
            ? "Fadlan oggolow kamaradda (Camera permission) geeska sare ee browser-ka."
            : "Kamarad lama helin ama browser-kan ma oggola. Ku fur Chrome/Edge."
        );
      }
    } else {
      localCamStreamRef.current?.getTracks().forEach((t) => t.stop());
      localCamStreamRef.current = null;
      setCamOn(false);
      await renegotiateAllPeers();
    }
  };

  const toggleScreenShare = async () => {
    if (!isHost) return;
    setMediaError(null);
    if (!screenOn) {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setMediaError(
          "Browser-kan gudihiisa lagama furi karo Screen Share. Fadlan link-ga ku fur Google Chrome ama Microsoft Edge!"
        );
        return;
      }
      try {
        // 4K Crisp Screen Share (No Glare / Detail Mode) with safe fallback
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              width: { ideal: 3840 },
              height: { ideal: 2160 },
              frameRate: { ideal: 30 },
            },
            audio: true,
          });
        } catch (firstErr) {
          const name = firstErr instanceof Error ? firstErr.name : "";
          if (name === "NotAllowedError" || name === "AbortError") {
            throw firstErr;
          }
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.contentHint = "detail";
          videoTrack.onended = () => {
            localScreenStreamRef.current = null;
            setScreenOn(false);
            renegotiateAllPeers();
          };
        }

        localScreenStreamRef.current = stream;
        setScreenOn(true);
        await renegotiateAllPeers();
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        if (name !== "AbortError") {
          setMediaError(
            name === "NotAllowedError"
              ? "Screen Share waa la diiday ama browser-kan gudihiisa ma oggola. Ku fur Google Chrome ama Edge!"
              : "Screen Share lama furi karin browser-kan gudihiisa — ku fur Google Chrome ama Edge."
          );
        }
      }
    } else {
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
      setScreenOn(false);
      await renegotiateAllPeers();
    }
  };

  const toggleHandRaise = async () => {
    const next = !handRaised;
    setHandRaised(next);
    if (channelRef.current) {
      await channelRef.current.track({
        name: userName,
        role: isHost ? "teacher" : "student",
        handRaised: next,
      });
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !channelRef.current) return;
    const msg: ChatMsg = {
      id: Date.now().toString(),
      sender: userName,
      role: isHost ? "teacher" : "student",
      text: chatInput.trim(),
      time: new Date().toLocaleTimeString("so-SO", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    setMessages((prev) => [...prev, msg]);
    channelRef.current.send({
      type: "broadcast",
      event: "chat-message",
      payload: msg,
    });
    setChatInput("");
  };

  const toggleFullscreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      stageRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const formatTimer = (totalSecs: number) => {
    const m = Math.floor(totalSecs / 60)
      .toString()
      .padStart(2, "0");
    const s = (totalSecs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas text-sm text-ink-2">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-ink" />
        Qolka casharka ayaa la furayaa…
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="card animate-fade-up w-full max-w-sm p-8 text-center">
          <span className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-ink-3">
            <MonitorPlay className="h-5 w-5" />
          </span>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            Casharkan lama helin
          </h1>
          <p className="mt-1.5 text-sm text-ink-2">Waxaa laga yaabaa inuu xirmay ama link-gu khaldan yahay.</p>
          <button onClick={() => router.push("/")} className="btn btn-primary mt-6 w-full">
            Ku noqo bogga hore
          </button>
        </div>
      </div>
    );
  }

  // Student Name Entry Gate
  if (!joined) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4">
        <div className="grid-backdrop pointer-events-none absolute inset-0" />
        <Link href="/" className="btn btn-ghost btn-sm absolute left-4 top-4 sm:left-6 sm:top-6">
          <ArrowLeft className="h-3.5 w-3.5" />
          Bogga hore
        </Link>
        <div className="animate-fade-up relative w-full max-w-[400px]">
          <BrandMark size={40} className="mx-auto mb-8" />
          <div className="card overflow-hidden">
            <div className="p-7">
              <span className="live-badge mb-4">
                <span className="live-dot" />
                Live hadda
              </span>
              <p className="eyebrow mb-1.5 text-accent-ink">{meeting.subject}</p>
              <h1 className="text-xl font-semibold tracking-tight text-ink">{meeting.title}</h1>
              <p className="mt-1 text-sm text-ink-2">Macalinka: {meeting.teacher_name}</p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!nameInput.trim()) return;
                localStorage.setItem("cn251_student_name", nameInput.trim());
                setUserName(nameInput.trim());
                setJoined(true);
              }}
              className="space-y-4 border-t border-line bg-canvas/40 p-7"
            >
              <div>
                <label className="label">Magacaaga</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Tusaale: Cabdiraxmaan Cali"
                  className="field py-3"
                />
                <p className="mt-1.5 text-xs text-ink-3">Macalinka iyo ardayda kale ayaa arkaya magacan.</p>
              </div>
              <button type="submit" className="btn btn-primary w-full py-3">
                Ku biir casharka
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const ctrl =
    "btn h-11 rounded-xl px-3.5 text-[13px] sm:px-4";

  return (
    <div className="room-shell flex h-[100dvh] flex-col overflow-hidden bg-canvas text-ink">
      {/* Hidden audio element for student to hear teacher */}
      {!isHost && <audio ref={remoteAudioRef} autoPlay playsInline />}

      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="live-badge shrink-0">
            <span className="live-dot" />
            Live
          </span>
          <div className="min-w-0 leading-tight">
            <h1 className="truncate text-sm font-semibold text-ink">{meeting.title}</h1>
            <p className="truncate text-xs text-ink-3">
              {meeting.subject} · {meeting.teacher_name}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Live Timer */}
          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs ${
              timeExceeded
                ? "border-live/40 bg-live/10 text-[#ff8b82]"
                : "border-line-strong bg-surface-2 text-ink-2"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span className="text-ink">{formatTimer(elapsedSeconds)}</span>
            <span className="hidden text-ink-3 sm:inline">/ {maxMinutes}:00</span>
          </div>

          <button
            onClick={() => {
              setShowParticipants(!showParticipants);
              setShowChat(false);
            }}
            className={`btn btn-sm ${showParticipants ? "btn-primary" : "btn-secondary"}`}
          >
            <Users className="h-3.5 w-3.5" />
            <span className="font-mono">{participants.length}</span>
          </button>
        </div>
      </header>

      {/* Time Exceeded / Call Time Off Banner (Teacher Only) */}
      {isHost && timeExceeded && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-live/30 bg-live/[0.08] px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2.5 text-ink">
            <AlertTriangle className="h-4 w-4 shrink-0 text-live" />
            <span>
              <span className="font-medium">Waqtiga casharka waa dhammaaday.</span>{" "}
              <span className="text-ink-2">Kordhi ama xir.</span>
              {timeOffCountdown !== null && (
                <span className="ml-2 rounded-md bg-live/20 px-2 py-0.5 font-mono text-xs text-[#ff8b82]">
                  {timeOffCountdown}s
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => extendTime(15)} className="btn btn-secondary btn-sm">
              <Plus className="h-3.5 w-3.5" />
              15 daqiiqo
            </button>
            <button onClick={endMeeting} className="btn btn-danger btn-sm">
              Xir hadda
            </button>
          </div>
        </div>
      )}

      {/* Media / Permission Error Banner */}
      {mediaError && (
        <div className="flex items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{mediaError}</span>
          </div>
          <button
            onClick={() => setMediaError(null)}
            className="text-amber-300 hover:text-white cursor-pointer"
            aria-label="Xir digniinta"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Student Audio Unblock Banner (if browser blocked autoplay) */}
      {!isHost && audioBlocked && (
        <div className="flex items-center justify-between gap-3 border-b border-blue-500/40 bg-blue-500/15 px-4 py-2 text-xs text-blue-100">
          <span>Browser-ka ayaa xiray codka macalinka. Riix badhanka si aad u maqasho:</span>
          <button
            onClick={() => {
              if (remoteAudioRef.current) {
                remoteAudioRef.current.muted = false;
                remoteAudioRef.current.volume = 1;
                remoteAudioRef.current
                  .play()
                  .then(() => setAudioBlocked(false))
                  .catch(() => {});
              }
            }}
            className="btn btn-primary btn-sm"
          >
            Fur Codka Macalinka
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Video Stage */}
        <div
          ref={stageRef}
          className="relative flex flex-1 items-center justify-center overflow-hidden bg-canvas p-2 sm:p-4"
        >
          <video
            ref={mainVideoRef}
            autoPlay
            playsInline
            muted={isHost}
            className={`crisp-screen-video h-full w-full rounded-xl border border-line bg-black object-contain ${
              (isHost && ((screenOn && showSelfPreview) || (!screenOn && camOn))) ||
              (!isHost && hasRemoteVideo)
                ? "block"
                : "hidden"
            }`}
          />

          {/* Host Screen-Sharing Active Card (prevents infinite mirror tunnel) */}
          {isHost && screenOn && !showSelfPreview && (
            <div className="animate-fade-up flex max-w-md flex-col items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-8 text-center">
              <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
                <MonitorUp className="h-7 w-7" />
              </span>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Shaashaddaada 4K waa la wadaagayaa
              </h2>
              <p className="mt-1.5 text-sm text-ink-2">
                Ardayda oo dhan waxay hadda si nadiif ah u arkayaan shaashaddaada. Waxaad furi kartaa casharkaaga (PDF, Slide, Code) — muraayad dib u soo noqonaysa ma jirto.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  onClick={toggleScreenShare}
                  className="btn btn-danger btn-sm"
                >
                  <MonitorOff className="h-4 w-4" />
                  Jooji Screen Share
                </button>
                <button
                  onClick={() => setShowSelfPreview(true)}
                  className="btn btn-secondary btn-sm"
                >
                  Eeg Preview
                </button>
              </div>
            </div>
          )}

          {/* Waiting placeholder when no video/screen is shared yet */}
          {((isHost && !screenOn && !camOn) || (!isHost && !hasRemoteVideo)) && (
            <div className="animate-fade-up flex max-w-sm flex-col items-center text-center">
              <span className="relative mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-line-strong bg-surface text-ink-2">
                <MonitorPlay className="h-6 w-6" />
                {!isHost && (
                  <span className="absolute -right-1 -top-1 h-3 w-3 animate-spin rounded-full border-2 border-line-strong border-t-ink" />
                )}
              </span>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                {isHost
                  ? "Diyaar baad tahay"
                  : `Waxaa la sugayaa ${meeting.teacher_name}`}
              </h2>
              <p className="mt-1.5 text-sm text-ink-2">
                {isHost
                  ? "Riix “Share screen” si ardaydu u arkaan shaashaddaada — tayo sare oo nadiif ah."
                  : "Marka macalinku furo shaashadda ama kamaradda, halkan ayay ka soo muuqanaysaa."}
              </p>
            </div>
          )}

          {/* Fullscreen Button */}
          <button
            onClick={toggleFullscreen}
            title="Shaashad buuxda"
            className="absolute right-4 top-4 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-black/50 text-ink-2 backdrop-blur-md transition-colors hover:text-ink sm:right-6 sm:top-6"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          {/* Host PiP Camera when Screen Sharing */}
          {isHost && screenOn && camOn && (
            <video
              ref={pipVideoRef}
              autoPlay
              playsInline
              muted
              className="absolute bottom-5 right-5 h-28 w-44 rounded-xl border border-line-strong object-cover shadow-[0_12px_40px_-8px_rgb(0_0_0/0.9)] sm:h-32 sm:w-52"
            />
          )}
        </div>

        {/* Side Panel: Chat or Participants */}
        {(showChat || showParticipants) && (
          <aside className="animate-fade-up absolute inset-0 z-20 flex flex-col bg-surface sm:static sm:w-80 sm:animate-none sm:border-l sm:border-line">
            <div className="flex h-12 items-center justify-between border-b border-line px-4">
              <h3 className="text-sm font-semibold text-ink">
                {showChat ? "Chat" : `Ka qaybgalayaasha · ${participants.length}`}
              </h3>
              <button
                onClick={() => {
                  setShowChat(false);
                  setShowParticipants(false);
                }}
                className="icon-btn"
                aria-label="Xir"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {showChat && (
              <>
                <div className="flex-1 space-y-4 overflow-y-auto p-4">
                  {messages.length === 0 ? (
                    <p className="mt-10 text-center text-xs text-ink-3">
                      Weli fariin lama dirin.
                    </p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="text-[13px]">
                        <div className="mb-0.5 flex items-baseline gap-2">
                          <span className={`font-medium ${m.role === "teacher" ? "text-accent-ink" : "text-ink"}`}>
                            {m.sender}
                          </span>
                          {m.role === "teacher" && (
                            <span className="rounded border border-accent/30 px-1 text-[10px] text-accent-ink">
                              Macalin
                            </span>
                          )}
                          <span className="ml-auto font-mono text-[10px] text-ink-3">{m.time}</span>
                        </div>
                        <p className="leading-relaxed text-ink-2">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={sendChat} className="flex gap-2 border-t border-line p-3">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Qor fariin…"
                    className="field py-2 text-[13px]"
                  />
                  <button type="submit" className="btn btn-primary px-3" aria-label="Dir">
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </>
            )}

            {showParticipants && (
              <ul className="flex-1 overflow-y-auto p-2">
                {participants.map((p) => (
                  <li
                    key={p.peerId}
                    className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] hover:bg-surface-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-3 text-[10px] font-semibold text-ink-2">
                        {(p.name || "?").slice(0, 1).toUpperCase()}
                      </span>
                      <span className="truncate font-medium text-ink">{p.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {p.handRaised && (
                        <span className="flex items-center gap-1 rounded-md bg-warn/15 px-1.5 py-0.5 text-[11px] text-warn">
                          <Hand className="h-3 w-3" /> Su&apos;aal
                        </span>
                      )}
                      <span className="text-[11px] text-ink-3">
                        {p.role === "teacher" ? "Macalin" : "Arday"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <footer className="flex shrink-0 items-center justify-center gap-2 border-t border-line bg-canvas px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-2.5">
        {/* Mic Toggle */}
        <button
          onClick={toggleMic}
          title={micOn ? "Aamusi" : "Fur makarafoonka"}
          className={`${ctrl} ${micOn ? "btn-secondary" : "btn-danger-soft"}`}
        >
          {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span className="hidden sm:inline">{micOn ? "Mute" : "Unmute"}</span>
        </button>

        {/* Teacher-only controls: Camera & Screen Share */}
        {isHost && (
          <>
            <button
              onClick={toggleCamera}
              title="Kamarad"
              className={`${ctrl} btn-secondary ${camOn ? "" : "text-ink-2"}`}
            >
              {camOn ? (
                <Video className="h-4 w-4 text-ok" />
              ) : (
                <VideoOff className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Kamarad</span>
            </button>

            <button
              onClick={toggleScreenShare}
              className={`${ctrl} ${screenOn ? "btn-secondary text-ok" : "btn-primary"}`}
            >
              {screenOn ? (
                <MonitorOff className="h-4 w-4" />
              ) : (
                <MonitorUp className="h-4 w-4" />
              )}
              <span>{screenOn ? "Jooji share" : "Share screen"}</span>
            </button>
          </>
        )}

        {/* Student Raise Hand */}
        {!isHost && (
          <button
            onClick={toggleHandRaise}
            className={`${ctrl} ${
              handRaised ? "bg-warn text-black hover:bg-[#f0b155]" : "btn-secondary"
            }`}
          >
            <Hand className="h-4 w-4" />
            <span className="hidden sm:inline">
              {handRaised ? "Deji gacanta" : "Gacan taag"}
            </span>
          </button>
        )}

        {/* Chat Toggle */}
        <button
          onClick={() => {
            setShowChat(!showChat);
            setShowParticipants(false);
          }}
          className={`${ctrl} ${showChat ? "btn-primary" : "btn-secondary"}`}
        >
          <MessageSquare className="h-4 w-4" />
          <span className="hidden sm:inline">Chat</span>
        </button>

        <span className="mx-1 hidden h-6 w-px bg-line-strong sm:block" />

        {/* Leave / End Meeting */}
        <button onClick={endMeeting} className={`${ctrl} btn-danger`}>
          <PhoneOff className="h-4 w-4" />
          <span>{isHost ? "Xir casharka" : "Ka bax"}</span>
        </button>
      </footer>
    </div>
  );
}
