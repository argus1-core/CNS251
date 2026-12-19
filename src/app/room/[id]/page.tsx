"use client";

export const runtime = "edge";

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
  Eye,
  Volume2,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import type { Room as LkRoom, RemoteVideoTrack } from "livekit-client";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { Meeting } from "@/types/database";

// STUN alone fails behind strict mobile/carrier NATs. Add a TURN relay with
// NEXT_PUBLIC_TURN_URLS (comma-separated), NEXT_PUBLIC_TURN_USERNAME and
// NEXT_PUBLIC_TURN_CREDENTIAL at build time.
const ICE_CONFIG: RTCConfiguration = (() => {
  const iceServers: RTCIceServer[] = [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
        "stun:stun.cloudflare.com:3478",
      ],
    },
  ];
  const turn = process.env.NEXT_PUBLIC_TURN_URLS;
  if (turn) {
    iceServers.push({
      urls: turn.split(",").map((u) => u.trim()).filter(Boolean),
      username: process.env.NEXT_PUBLIC_TURN_USERNAME,
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
    });
  }
  return { iceServers };
})();

// Media server (SFU) like Google Meet / Zoom. When set, video, sound and
// screen share go through LiveKit; otherwise the peer-to-peer path is used.
const SFU_URL = process.env.NEXT_PUBLIC_LIVEKIT_URL || "";
const USE_SFU = Boolean(SFU_URL);

const makeId = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

// Wait until ICE candidates are gathered (or a short timeout) so the offer or
// answer goes out complete in one message.
function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2500) {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      clearTimeout(timer);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = setTimeout(done, timeoutMs);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

const REACTIONS = ["❤️", "🔥", "👏", "😂", "💯"];

// Stable per-name colour, like stream chats do, so people are easy to follow.
const NAME_COLORS = [
  "#9dbbf7",
  "#f7a59d",
  "#8fdcaa",
  "#f3d27a",
  "#d3a8f5",
  "#7fd8e0",
  "#f5a8d4",
  "#c4e17f",
];
function nameColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return NAME_COLORS[Math.abs(h) % NAME_COLORS.length];
}

interface ChatMsg {
  id: string;
  sender: string;
  role: "teacher" | "student" | "system";
  text: string;
  time: string;
}

interface Participant {
  peerId: string;
  name: string;
  role: "teacher" | "student";
  handRaised?: boolean;
  guest?: boolean;
  video?: boolean;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  x: number;
}

type PendingAction = "chat" | "hand" | "mic" | null;

const nowTime = () =>
  new Date().toLocaleTimeString("so-SO", { hour: "2-digit", minute: "2-digit" });

export default function LiveRoomPage() {
  const params = useParams();
  const router = useRouter();
  const meetingId = params.id as string;

  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [loading, setLoading] = useState(true);
  const [isHost, setIsHost] = useState(false);
  const [userName, setUserName] = useState("");
  // Everyone is connected as soon as the page loads (Kick-style): students
  // watch as guests and only give a name when they want to take part.
  const [joined, setJoined] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [showNameForm, setShowNameForm] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  // Media States
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Room UI States
  const [chatOpen, setChatOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<"chat" | "people">("chat");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [unread, setUnread] = useState(0);
  const [chatInput, setChatInput] = useState("");
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [showSelfPreview, setShowSelfPreview] = useState(false);
  // What the teacher picked in the share dialog: "monitor" (whole screen),
  // "window" or "browser" (a tab). Only a tab can be previewed safely —
  // a screen or window may contain this page and loop forever.
  const [shareSurface, setShareSurface] = useState<string>("");
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);

  // Timer & Call Time Off States
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [maxMinutes, setMaxMinutes] = useState(60);
  const [timeExceeded, setTimeExceeded] = useState(false);
  const [timeOffCountdown, setTimeOffCountdown] = useState<number | null>(null);

  // Refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mainVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioBoxRef = useRef<HTMLDivElement | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const hostSendersRef = useRef<
    Map<string, { video: RTCRtpSender; mic: RTCRtpSender; sys: RTCRtpSender }>
  >(new Map());
  const studentMicSenderRef = useRef<RTCRtpSender | null>(null);
  const sfuRoomRef = useRef<LkRoom | null>(null);
  const sfuVideoTrackRef = useRef<RemoteVideoTrack | null>(null);
  const sessionIdsRef = useRef<Map<string, string>>(new Map());
  const hostPresentRef = useRef(false);
  const lastJoinAtRef = useRef(0);
  const badSinceRef = useRef<number | null>(null);
  const [hostPresent, setHostPresent] = useState(false);
  const [hostVideo, setHostVideo] = useState(false);
  const [connState, setConnState] = useState<string>("new");
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  const peerIdRef = useRef<string>(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  );
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabase>["channel"]> | null>(null);
  const subscribedRef = useRef(false);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, { sid: string; candidate: RTCIceCandidateInit }[]>>(
    new Map()
  );
  const localCamStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const localMicStreamRef = useRef<MediaStream | null>(null);
  const peakViewersRef = useRef<number>(0);
  const userNameRef = useRef("");
  const handRaisedRef = useRef(false);
  const messagesRef = useRef<ChatMsg[]>([]);
  const chatOpenRef = useRef(true);
  const prevPresenceRef = useRef<Map<string, { name: string; hand: boolean }>>(new Map());
  const firstSyncRef = useRef(true);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    chatOpenRef.current = chatOpen && panelTab === "chat";
    if (chatOpenRef.current) setUnread(0);
  }, [chatOpen, panelTab]);

  const pushMessage = useCallback((msg: ChatMsg) => {
    setMessages((prev) => [...prev.slice(-199), msg]);
    if (!chatOpenRef.current) setUnread((n) => n + 1);
  }, []);

  const pushSystem = useCallback(
    (text: string) =>
      pushMessage({
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: "",
        role: "system",
        text,
        time: nowTime(),
      }),
    [pushMessage]
  );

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
          const n = savedTeacherName || data.teacher_name;
          setIsHost(true);
          userNameRef.current = n;
          setUserName(n);
        } else {
          // Returning students keep their name; new ones watch as guests.
          const savedStudent = (localStorage.getItem("cn251_student_name") || "").trim();
          setNameInput(savedStudent);
          if (savedStudent) {
            userNameRef.current = savedStudent;
            setUserName(savedStudent);
          }
        }
        setJoined(Boolean(data.is_live));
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

  // 3. Helper to end meeting (Host) / leave (student)
  const endMeeting = useCallback(async () => {
    localCamStreamRef.current?.getTracks().forEach((t) => t.stop());
    localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
    localMicStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcsRef.current.forEach((pc) => pc.close());
    pcsRef.current.clear();
    sfuRoomRef.current?.disconnect();

    if (isHost && isSupabaseConfigured && meeting) {
      const supabase = getSupabase();
      const mins = Math.max(
        1,
        Math.round((Date.now() - new Date(meeting.started_at).getTime()) / 60000)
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

    const tick = () => {
      const secs = Math.max(
        0,
        Math.floor((Date.now() - new Date(meeting.started_at).getTime()) / 1000)
      );
      setElapsedSeconds(secs);

      if (isHost && secs >= maxMinutes * 60) {
        if (!timeExceeded) {
          setTimeExceeded(true);
          setTimeOffCountdown(60); // 60 seconds grace period before Call Time Off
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
    };
    tick();
    const interval = setInterval(tick, 1000);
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

  // 5. Media plumbing.
  // Teacher → each student uses ONE fixed set of transceivers:
  //   [0] video (screen or camera)  [1] teacher mic ⇄ student mic  [2] screen/system audio
  // Turning camera / screen / mic on or off only swaps tracks with replaceTrack(),
  // so the connection is never renegotiated (renegotiation races were what broke
  // video and sound mid-lesson).
  const currentHostTracks = () => ({
    video:
      localScreenStreamRef.current?.getVideoTracks()[0] ||
      localCamStreamRef.current?.getVideoTracks()[0] ||
      null,
    mic: localMicStreamRef.current?.getAudioTracks()[0] || null,
    sys: localScreenStreamRef.current?.getAudioTracks()[0] || null,
  });

  const applyHostTracks = useCallback(() => {
    const t = currentHostTracks();
    hostSendersRef.current.forEach((s) => {
      s.video.replaceTrack(t.video).catch(() => {});
      s.mic.replaceTrack(t.mic).catch(() => {});
      s.sys.replaceTrack(t.sys).catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One <audio> element per remote audio track: a single element holding
  // several audio tracks only plays one of them in some browsers.
  const detachAudio = useCallback((prefix: string) => {
    audioElsRef.current.forEach((el, key) => {
      if (key.startsWith(prefix)) {
        el.srcObject = null;
        el.remove();
        audioElsRef.current.delete(key);
      }
    });
  }, []);

  const attachAudio = useCallback(
    (key: string, track: MediaStreamTrack) => {
      detachAudio(key);
      const el = document.createElement("audio");
      el.autoplay = true;
      el.setAttribute("playsinline", "");
      el.srcObject = new MediaStream([track]);
      (audioBoxRef.current || document.body).appendChild(el);
      audioElsRef.current.set(key, el);
      el.play()
        .then(() => setAudioBlocked(false))
        .catch(() => setAudioBlocked(true));
      track.addEventListener("ended", () => detachAudio(key));
    },
    [detachAudio]
  );

  const presencePayload = useCallback(
    () => ({
      name: userNameRef.current,
      role: isHost ? "teacher" : "student",
      handRaised: handRaisedRef.current,
      guest: !isHost && !userNameRef.current,
      // Students use this to know whether there is a picture to show.
      video: isHost
        ? Boolean(localScreenStreamRef.current || localCamStreamRef.current)
        : undefined,
    }),
    [isHost]
  );

  const announce = useCallback(() => {
    if (channelRef.current && subscribedRef.current) {
      channelRef.current.track(presencePayload()).catch(() => {});
    }
  }, [presencePayload]);

  // 6. Supabase Realtime: signaling, presence, chat
  useEffect(() => {
    if (!joined || !isSupabaseConfigured || !meetingId) return;

    const supabase = getSupabase();
    const myPeerId = isHost ? "host" : peerIdRef.current;
    firstSyncRef.current = true;
    prevPresenceRef.current = new Map();
    hostPresentRef.current = false;

    const channel = supabase.channel(`room-${meetingId}`, {
      config: {
        presence: { key: myPeerId },
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

    // Descriptions already carry every candidate gathered before they were
    // sent; only later candidates are trickled, which keeps message count low.
    const described = new WeakSet<RTCPeerConnection>();

    const signal = (payload: Record<string, unknown>) =>
      channel.send({
        type: "broadcast",
        event: "webrtc-signal",
        payload: { ...payload, from: myPeerId },
      });

    const closePeer = (peerId: string) => {
      const pc = pcsRef.current.get(peerId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      }
      pcsRef.current.delete(peerId);
      hostSendersRef.current.delete(peerId);
      sessionIdsRef.current.delete(peerId);
      pendingIceRef.current.delete(peerId);
      detachAudio(`${peerId}:`);
      if (!isHost && peerId === "host") studentMicSenderRef.current = null;
    };

    const newPc = (peerId: string, sid: string) => {
      const pc = new RTCPeerConnection(ICE_CONFIG);

      pc.onicecandidate = (e) => {
        if (e.candidate && described.has(pc)) {
          signal({ type: "ice-candidate", to: peerId, sid, candidate: e.candidate.toJSON() });
        }
      };

      pc.ontrack = (e) => {
        const track = e.track;
        if (track.kind === "audio") {
          attachAudio(`${peerId}:${track.id}`, track);
          return;
        }
        if (!isHost && mainVideoRef.current) {
          mainVideoRef.current.srcObject = new MediaStream([track]);
          mainVideoRef.current.play().catch(() => {});
          setHasRemoteVideo(true);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pcsRef.current.get(peerId) !== pc) return;
        if (!isHost) setConnState(pc.connectionState);
        // Teacher drops dead links; the student's watchdog asks again.
        if (isHost && pc.connectionState === "failed") closePeer(peerId);
      };

      pcsRef.current.set(peerId, pc);
      sessionIdsRef.current.set(peerId, sid);
      return pc;
    };

    const flushIce = async (peerId: string, pc: RTCPeerConnection, sid: string) => {
      const queued = pendingIceRef.current.get(peerId) || [];
      pendingIceRef.current.delete(peerId);
      for (const q of queued) {
        if (q.sid !== sid) continue;
        await pc.addIceCandidate(q.candidate).catch(() => {});
      }
    };

    const sendDescription = async (
      pc: RTCPeerConnection,
      peerId: string,
      sid: string,
      type: "offer" | "answer"
    ) => {
      await waitForIceGathering(pc);
      if (pcsRef.current.get(peerId) !== pc || !pc.localDescription) return;
      described.add(pc);
      signal({
        type,
        to: peerId,
        sid,
        sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
      });
    };

    // Teacher: (re)build the link to one student from scratch.
    const offerToStudent = async (studentId: string) => {
      closePeer(studentId);
      const sid = makeId();
      const pc = newPc(studentId, sid);
      const sendEncodings = [{ maxBitrate: 2_500_000, maxFramerate: 30 }];
      const video = pc.addTransceiver("video", { direction: "sendonly", sendEncodings }).sender;
      const mic = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      const sys = pc.addTransceiver("audio", { direction: "sendonly" }).sender;
      hostSendersRef.current.set(studentId, { video, mic, sys });
      const t = currentHostTracks();
      await Promise.all([
        video.replaceTrack(t.video),
        mic.replaceTrack(t.mic),
        sys.replaceTrack(t.sys),
      ]).catch(() => {});
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendDescription(pc, studentId, sid, "offer");
      } catch {
        closePeer(studentId);
      }
    };

    // Student: ask the teacher for a (fresh) link, at most once every 3 s.
    const requestJoin = (delay = 0) => {
      setTimeout(() => {
        if (!subscribedRef.current) return;
        if (Date.now() - lastJoinAtRef.current < 3000) return;
        lastJoinAtRef.current = Date.now();
        signal({ type: "student-join", to: "host" });
      }, delay);
    };

    channel.on("broadcast", { event: "webrtc-signal" }, async ({ payload }) => {
      if (USE_SFU) return; // media goes through the SFU instead
      if (payload.to !== myPeerId && payload.to !== "all") return;
      const from = payload.from as string;

      try {
        if (payload.type === "student-join" && isHost) {
          await offerToStudent(from);
          // Late joiners see the recent conversation instead of an empty chat.
          const history = messagesRef.current.filter((m) => m.role !== "system").slice(-50);
          if (history.length > 0) {
            channel.send({
              type: "broadcast",
              event: "chat-history",
              payload: { to: from, messages: history },
            });
          }
        } else if (payload.type === "offer" && !isHost) {
          const sid = payload.sid as string;
          closePeer("host");
          const pc = newPc("host", sid);
          setConnState("connecting");
          await pc.setRemoteDescription(payload.sdp);
          await flushIce("host", pc, sid);
          // Second m-line is the two-way mic channel; attach ours (or silence).
          const micTx = pc.getTransceivers().filter((t) => t.receiver.track.kind === "audio")[0];
          if (micTx) {
            micTx.direction = "sendrecv";
            await micTx.sender
              .replaceTrack(localMicStreamRef.current?.getAudioTracks()[0] || null)
              .catch(() => {});
            studentMicSenderRef.current = micTx.sender;
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendDescription(pc, "host", sid, "answer");
        } else if (payload.type === "answer" && isHost) {
          const pc = pcsRef.current.get(from);
          if (!pc || sessionIdsRef.current.get(from) !== payload.sid) return; // stale
          await pc.setRemoteDescription(payload.sdp);
          await flushIce(from, pc, payload.sid as string);
        } else if (payload.type === "ice-candidate") {
          const pc = pcsRef.current.get(from);
          if (pc && pc.remoteDescription && sessionIdsRef.current.get(from) === payload.sid) {
            await pc.addIceCandidate(payload.candidate).catch(() => {});
          } else {
            const list = pendingIceRef.current.get(from) || [];
            list.push({ sid: payload.sid as string, candidate: payload.candidate });
            pendingIceRef.current.set(from, list.slice(-60));
          }
        }
      } catch (err) {
        console.warn("[room] signaling error", payload.type, err);
      }
    });

    channel.on("broadcast", { event: "chat-message" }, ({ payload }) => {
      pushMessage(payload as ChatMsg);
    });

    channel.on("broadcast", { event: "chat-history" }, ({ payload }) => {
      if (payload.to !== myPeerId) return;
      const history = (payload.messages || []) as ChatMsg[];
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...history.filter((m) => !seen.has(m.id)), ...prev];
      });
    });

    channel.on("broadcast", { event: "reaction" }, ({ payload }) => {
      spawnReaction(payload.emoji as string);
    });

    channel.on("presence", { event: "sync" }, async () => {
      const state = channel.presenceState();
      const list: Participant[] = [];
      Object.entries(state).forEach(([key, presences]) => {
        const p = presences[presences.length - 1] as unknown as Participant;
        if (p) list.push({ ...p, peerId: key });
      });
      setParticipants(list);

      // Join / hand-raise notices in chat (skip the very first snapshot).
      const prevMap = prevPresenceRef.current;
      const next = new Map<string, { name: string; hand: boolean }>();
      list.forEach((p) => {
        const cur = { name: p.name || "", hand: Boolean(p.handRaised) };
        next.set(p.peerId, cur);
        if (firstSyncRef.current || p.peerId === myPeerId) return;
        const prev = prevMap.get(p.peerId);
        if (cur.name && !prev?.name) {
          pushSystem(
            p.role === "teacher" ? `${cur.name} (Macalin) ayaa soo galay` : `${cur.name} ayaa soo galay`
          );
        }
        if (cur.hand && !prev?.hand && cur.name) {
          pushSystem(`✋ ${cur.name} wuxuu taagay gacanta`);
        }
      });
      firstSyncRef.current = false;
      prevPresenceRef.current = next;

      if (isHost) {
        // Free links of students who left (only ones we had seen in presence).
        prevMap.forEach((_, id) => {
          if (!next.has(id) && pcsRef.current.has(id)) closePeer(id);
        });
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
      } else {
        const host = list.find((p) => p.role === "teacher");
        const present = Boolean(host);
        setHostPresent(present);
        if (!USE_SFU) setHostVideo(Boolean(host?.video));
        if (!USE_SFU && present && !hostPresentRef.current) {
          // Teacher (re)appeared — e.g. joined after us or reloaded the page.
          requestJoin(200 + Math.random() * 1000);
        }
        if (!USE_SFU && !present && hostPresentRef.current) {
          closePeer("host");
          setHasRemoteVideo(false);
          setConnState("new");
        }
        hostPresentRef.current = present;
      }
    });

    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        subscribedRef.current = true;
        await channel.track(presencePayload());
        if (!isHost && !USE_SFU) requestJoin(0);
      }
    });

    // Student watchdog: if the link is missing, failed or stuck, ask again.
    const watchdog = isHost || USE_SFU
      ? null
      : setInterval(() => {
          if (!hostPresentRef.current) return;
          const pc = pcsRef.current.get("host");
          const st = pc?.connectionState;
          const now = Date.now();
          if (st === "connected") {
            badSinceRef.current = null;
            return;
          }
          if (badSinceRef.current === null) badSinceRef.current = now;
          const stuck = now - badSinceRef.current > 15000;
          if ((!pc && now - lastJoinAtRef.current > 5000) || st === "failed" || st === "closed" || stuck) {
            badSinceRef.current = now;
            requestJoin(0);
          }
        }, 3000);

    return () => {
      if (watchdog) clearInterval(watchdog);
      subscribedRef.current = false;
      [...pcsRef.current.keys()].forEach(closePeer);
      detachAudio("");
      supabase.removeChannel(channel);
    };
    // spawnReaction is stable (only uses setState)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, isHost, meetingId, presencePayload, pushMessage, pushSystem, attachAudio, detachAudio]);

  // 6b. SFU media (LiveKit), used when NEXT_PUBLIC_LIVEKIT_URL is set.
  // Like Google Meet / Zoom: the teacher uploads ONE copy of screen, camera and
  // sound to the media server, which forwards it to every student in the
  // quality each student's connection can take (simulcast + adaptive stream).
  // Chat and presence keep running over Supabase above.
  const syncSfuTracks = useCallback(async () => {
    const room = sfuRoomRef.current;
    if (!room) return;
    const lk = await import("livekit-client");
    const S = lk.Track.Source;
    const lp = room.localParticipant;
    const screen = localScreenStreamRef.current;
    const want: { source: (typeof S)[keyof typeof S]; track: MediaStreamTrack | null; opts: object }[] =
      isHost
        ? [
            {
              source: S.ScreenShare,
              track: screen?.getVideoTracks()[0] || null,
              opts: {
                // 4K text, ~8 Mbps once; weaker students get 1080p/720p layers.
                videoEncoding: { maxBitrate: 8_000_000, maxFramerate: 30 },
                simulcast: true,
                screenShareSimulcastLayers: [lk.ScreenSharePresets.h1080fps15, lk.ScreenSharePresets.h720fps15],
                degradationPreference: "maintain-resolution",
              },
            },
            {
              source: S.ScreenShareAudio,
              track: screen?.getAudioTracks()[0] || null,
              opts: { audioPreset: lk.AudioPresets.musicHighQualityStereo, dtx: false, red: true },
            },
            {
              source: S.Camera,
              track: localCamStreamRef.current?.getVideoTracks()[0] || null,
              opts: { videoEncoding: { maxBitrate: 2_500_000, maxFramerate: 30 }, simulcast: true },
            },
            {
              source: S.Microphone,
              track: localMicStreamRef.current?.getAudioTracks()[0] || null,
              opts: { audioPreset: lk.AudioPresets.musicHighQuality, dtx: false, red: true },
            },
          ]
        : [
            {
              source: S.Microphone,
              track: localMicStreamRef.current?.getAudioTracks()[0] || null,
              opts: { audioPreset: lk.AudioPresets.speech, dtx: true, red: true },
            },
          ];

    for (const w of want) {
      const pub = lp.getTrackPublication(w.source);
      const current = pub?.track?.mediaStreamTrack || null;
      if (current === w.track) continue;
      if (pub?.track) await lp.unpublishTrack(pub.track, false).catch(() => {});
      if (w.track) {
        await lp
          .publishTrack(w.track, { source: w.source, ...w.opts })
          .catch((e) => console.warn("[sfu] publish failed", w.source, e));
      }
    }
  }, [isHost]);

  // Show the teacher's screen (preferred) or camera on the main stage.
  const refreshSfuVideo = useCallback(async () => {
    const room = sfuRoomRef.current;
    if (!room || isHost) return;
    const lk = await import("livekit-client");
    const host = room.remoteParticipants.get("host");
    const track = (host?.getTrackPublication(lk.Track.Source.ScreenShare)?.videoTrack ||
      host?.getTrackPublication(lk.Track.Source.Camera)?.videoTrack ||
      null) as RemoteVideoTrack | null;
    const el = mainVideoRef.current;
    if (!el) return;
    if (sfuVideoTrackRef.current && sfuVideoTrackRef.current !== track) {
      sfuVideoTrackRef.current.detach(el);
    }
    sfuVideoTrackRef.current = track;
    if (track) {
      track.attach(el);
      el.muted = true;
      el.play().catch(() => {});
    }
    setHasRemoteVideo(Boolean(track));
    setHostVideo(Boolean(track));
  }, [isHost]);

  useEffect(() => {
    if (!USE_SFU || !joined || !meetingId) return;
    let stopped = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = async () => {
      if (stopped) return;
      setConnState("connecting");
      try {
        const lk = await import("livekit-client");
        const res = await fetch("/api/livekit-token", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            meetingId,
            identity: isHost ? "host" : peerIdRef.current,
            name: userNameRef.current,
            teacherId: isHost ? sessionStorage.getItem("cn251_teacher_id") : undefined,
          }),
        });
        if (!res.ok) throw new Error(`token ${res.status}`);
        const { token, url } = (await res.json()) as { token: string; url?: string };

        const room = new lk.Room({ adaptiveStream: true, dynacast: true });
        const audioKey = (identity: string, sid: string) => `sfu:${identity}:${sid}`;

        room
          .on(lk.RoomEvent.TrackSubscribed, (track, pub, participant) => {
            if (track.kind === lk.Track.Kind.Audio) {
              attachAudio(audioKey(participant.identity, pub.trackSid), track.mediaStreamTrack);
            } else {
              refreshSfuVideo();
            }
          })
          .on(lk.RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
            if (track.kind === lk.Track.Kind.Audio) {
              detachAudio(audioKey(participant.identity, pub.trackSid));
            } else {
              refreshSfuVideo();
            }
          })
          .on(lk.RoomEvent.ParticipantDisconnected, () => refreshSfuVideo())
          .on(lk.RoomEvent.ConnectionStateChanged, (state) => {
            if (state === lk.ConnectionState.Connected) setConnState("connected");
            else if (state === lk.ConnectionState.Reconnecting || state === lk.ConnectionState.SignalReconnecting)
              setConnState("disconnected");
            else if (state === lk.ConnectionState.Connecting) setConnState("connecting");
          })
          .on(lk.RoomEvent.Disconnected, () => {
            if (sfuRoomRef.current === room) sfuRoomRef.current = null;
            detachAudio("sfu:");
            setHasRemoteVideo(false);
            if (!stopped) {
              setConnState("failed");
              retryTimer = setTimeout(connect, 3000);
            }
          });

        await room.connect(url || SFU_URL, token);
        if (stopped) {
          room.disconnect();
          return;
        }
        sfuRoomRef.current = room;
        setConnState("connected");
        await syncSfuTracks();
        await refreshSfuVideo();
      } catch (err) {
        console.warn("[sfu] connect failed", err);
        if (!stopped) {
          setConnState("failed");
          retryTimer = setTimeout(connect, 4000);
        }
      }
    };

    connect();
    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      sfuRoomRef.current?.disconnect();
      sfuRoomRef.current = null;
      detachAudio("sfu:");
    };
  }, [joined, isHost, meetingId, attachAudio, detachAudio, syncSfuTracks, refreshSfuVideo]);

  // After any local mic / camera / screen change, send it to the students.
  const pushMediaChange = () => {
    if (USE_SFU) {
      syncSfuTracks().catch((e) => console.warn("[sfu] sync failed", e));
      return;
    }
    if (isHost) applyHostTracks();
    else
      studentMicSenderRef.current
        ?.replaceTrack(localMicStreamRef.current?.getAudioTracks()[0] || null)
        .catch(() => {});
  };

  // Re-announce presence when the name or hand changes — without reconnecting video.
  useEffect(() => {
    userNameRef.current = userName;
    handRaisedRef.current = handRaised;
    if (channelRef.current && subscribedRef.current) {
      channelRef.current.track(presencePayload()).catch(() => {});
    }
  }, [userName, handRaised, presencePayload]);

  // Ensure student video starts playing once unhidden
  useEffect(() => {
    if (!isHost && hasRemoteVideo && mainVideoRef.current) {
      mainVideoRef.current.play().catch(() => {});
    }
  }, [isHost, hasRemoteVideo]);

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

  // Keep chat pinned to the newest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, chatOpen, panelTab]);

  // Keep fullscreen icon honest when user presses Esc
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const unlockAudio = () => {
    const els = [...audioElsRef.current.values()];
    if (els.length === 0) {
      setAudioBlocked(false);
      return;
    }
    Promise.all(
      els.map((el) => {
        el.muted = false;
        el.volume = 1;
        return el.play();
      })
    )
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  };

  // Guests must pick a name before taking part — open the inline form.
  const requireName = (action: PendingAction) => {
    // Read the ref: this may run from a callback created before the name was set.
    if (isHost || userNameRef.current) return true;
    setPendingAction(action);
    setShowNameForm(true);
    setChatOpen(true);
    setPanelTab("chat");
    return false;
  };

  // 8. Media Controls
  const toggleMic = async () => {
    if (!requireName("mic")) return;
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
            channelCount: 1,
            sampleRate: 48000,
          },
        });
        localMicStreamRef.current = stream;
        setMicOn(true);
        pushMediaChange();
        unlockAudio(); // this click is a user gesture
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
      pushMediaChange();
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
        pushMediaChange();
        announce();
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
      pushMediaChange();
      announce();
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
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              // 1080p keeps text sharp while the teacher's PC can still encode
              // one copy per student; 4K per student overloaded the uplink.
              width: USE_SFU ? { ideal: 3840 } : { ideal: 1920, max: 1920 },
              height: USE_SFU ? { ideal: 2160 } : { ideal: 1080, max: 1080 },
              frameRate: USE_SFU ? { ideal: 30, max: 30 } : { ideal: 20, max: 30 },
            },
            // System / tab sound as-is (no voice filters on music or videos).
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
            systemAudio: "include",
            // Hide this lesson tab from the picker so it can't share itself.
            selfBrowserSurface: "exclude",
            surfaceSwitching: "include",
            preferCurrentTab: false,
          } as DisplayMediaStreamOptions);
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
            setShowSelfPreview(false);
            setShareSurface("");
            pushMediaChange();
            announce();
          };
        }

        const surface =
          (videoTrack?.getSettings() as MediaTrackSettings & { displaySurface?: string })
            ?.displaySurface || "monitor";
        setShareSurface(surface);
        setShowSelfPreview(false);
        localScreenStreamRef.current = stream;
        setScreenOn(true);
        pushMediaChange();
        announce();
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
      setShowSelfPreview(false);
      setShareSurface("");
      pushMediaChange();
      announce();
    }
  };

  const toggleHandRaise = () => {
    if (!requireName("hand")) return;
    setHandRaised((h) => !h);
  };

  const submitName = (e: React.FormEvent) => {
    e.preventDefault();
    const n = nameInput.trim().slice(0, 32);
    if (!n) return;
    localStorage.setItem("cn251_student_name", n);
    userNameRef.current = n;
    setUserName(n);
    setShowNameForm(false);
    unlockAudio(); // this click is a user gesture — good moment to start sound
    const action = pendingAction;
    setPendingAction(null);
    if (action === "hand") setHandRaised(true);
    if (action === "chat") setTimeout(() => chatInputRef.current?.focus(), 50);
    if (action === "mic") setTimeout(() => toggleMic(), 0);
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireName("chat")) return;
    if (!chatInput.trim() || !channelRef.current) return;
    const msg: ChatMsg = {
      id: `${isHost ? "host" : peerIdRef.current}-${Date.now()}`,
      sender: userName,
      role: isHost ? "teacher" : "student",
      text: chatInput.trim().slice(0, 500),
      time: nowTime(),
    };
    pushMessage(msg);
    channelRef.current.send({
      type: "broadcast",
      event: "chat-message",
      payload: msg,
    });
    setChatInput("");
  };

  function spawnReaction(emoji: string) {
    const r: FloatingReaction = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      emoji,
      x: 8 + Math.random() * 30,
    };
    setReactions((prev) => [...prev.slice(-24), r]);
    setTimeout(() => setReactions((prev) => prev.filter((p) => p.id !== r.id)), 2600);
  }

  const sendReaction = (emoji: string) => {
    spawnReaction(emoji);
    channelRef.current?.send({ type: "broadcast", event: "reaction", payload: { emoji } });
  };

  const toggleFullscreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      stageRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const formatTimer = (totalSecs: number) => {
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60)
      .toString()
      .padStart(2, "0");
    const s = (totalSecs % 60).toString().padStart(2, "0");
    return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas text-sm text-ink-2">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-ink" />
        Qolka casharka ayaa la furayaa…
      </div>
    );
  }

  if (!meeting || !meeting.is_live) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="card animate-fade-up w-full max-w-sm p-8 text-center">
          <span className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-ink-3">
            <MonitorPlay className="h-5 w-5" />
          </span>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            {meeting ? "Casharkan wuu dhammaaday" : "Casharkan lama helin"}
          </h1>
          <p className="mt-1.5 text-sm text-ink-2">
            {meeting
              ? "Live-ka hadda ma socdo. Ka eeg bogga hore casharada hadda socda."
              : "Waxaa laga yaabaa inuu xirmay ama link-gu khaldan yahay."}
          </p>
          <button onClick={() => router.push("/")} className="btn btn-primary mt-6 w-full">
            Ku noqo bogga hore
          </button>
        </div>
      </div>
    );
  }

  const ctrl = "btn h-11 rounded-xl px-3.5 text-[13px] sm:px-4";
  const isGuest = !isHost && !userName;
  const viewerCount = participants.filter((p) => p.role === "student").length;
  const named = participants
    .filter((p) => p.name)
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === "teacher" ? -1 : 1;
      if (Boolean(a.handRaised) !== Boolean(b.handRaised)) return a.handRaised ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  const guestCount = participants.filter((p) => !p.name).length;
  const raisedCount = participants.filter((p) => p.handRaised).length;
  const showVideo =
    (isHost && ((screenOn && showSelfPreview) || (!screenOn && camOn))) ||
    (!isHost && hasRemoteVideo && hostVideo);
  // What a student sees while there is no picture yet.
  const studentWait = !hostPresent
    ? {
        title: `Waxaa la sugayaa ${meeting.teacher_name}`,
        body: "Macalinku weli ma soo galin qolka. Bogga ha xirin — si toos ah ayaad ugu xirmaysaa.",
      }
    : connState === "failed" || connState === "disconnected"
    ? {
        title: "Xiriirka ayaa dib loo samaynayaa…",
        body: "Internet-ka ayaa go'ay ama daciif ah. Dib ayaa si toos ah loo isku dayayaa.",
      }
    : connState !== "connected"
    ? {
        title: "Waa lagu xirayaa casharka…",
        body: "Dhawr ilbiriqsi sug — muuqaalka iyo codka ayaa soo socda.",
      }
    : {
        title: `${meeting.teacher_name} weli ma furin shaashadda`,
        body: "Codka macalinka waad maqli kartaa. Marka uu furo shaashadda ama kamaradda, halkan ayay ka soo muuqan doontaa.",
      };

  return (
    <div className="room-shell flex h-[100dvh] flex-col overflow-hidden bg-canvas text-ink">
      {/* Hidden audio element for student to hear teacher */}
      {/* Remote audio elements (one per track) are added here */}
      <div ref={audioBoxRef} className="hidden" aria-hidden />

      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          {!isHost && (
            <Link href="/" className="icon-btn shrink-0" aria-label="Bogga hore">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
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
          <span
            className="hidden items-center gap-1.5 rounded-lg border border-live/30 bg-live/10 px-2.5 py-1.5 text-xs text-[#ff8b82] sm:flex"
            title="Daawadayaasha hadda"
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="font-mono font-semibold">{viewerCount}</span>
          </span>

          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs ${
              timeExceeded
                ? "border-live/40 bg-live/10 text-[#ff8b82]"
                : "border-line-strong bg-surface-2 text-ink-2"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span className="text-ink">{formatTimer(elapsedSeconds)}</span>
            {isHost && <span className="hidden text-ink-3 sm:inline">/ {maxMinutes}:00</span>}
          </div>

          <button
            onClick={() => setChatOpen((o) => !o)}
            className="btn btn-secondary btn-sm relative hidden lg:inline-flex"
            title={chatOpen ? "Qari chat-ka" : "Muuji chat-ka"}
          >
            {chatOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
            {!chatOpen && unread > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-live px-1 font-mono text-[10px] text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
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
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{mediaError}</span>
          </div>
          <button
            onClick={() => setMediaError(null)}
            className="cursor-pointer text-amber-300 hover:text-white"
            aria-label="Xir digniinta"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Content: stream left, chat right (desktop) / chat below (phone) */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className={`flex min-h-0 min-w-0 flex-col lg:flex-1 ${chatOpen ? "" : "flex-1"}`}>
          {/* Video Stage */}
          <div
            ref={stageRef}
            className={`relative flex items-center justify-center overflow-hidden bg-black ${
              chatOpen ? "aspect-video w-full shrink-0 lg:aspect-auto lg:min-h-0 lg:flex-1" : "min-h-0 flex-1"
            }`}
          >
            <video
              ref={mainVideoRef}
              autoPlay
              playsInline
              // Teacher's sound plays through the separate <audio> element,
              // so the video stays muted and can always autoplay.
              muted
              className={`crisp-screen-video h-full w-full bg-black object-contain ${showVideo ? "block" : "hidden"}`}
            />

            {/* Host Screen-Sharing Active Card (prevents infinite mirror tunnel) */}
            {isHost && screenOn && !showSelfPreview && (
              <div className="animate-fade-up m-4 flex max-w-md flex-col items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center sm:p-8">
                <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
                  <MonitorUp className="h-7 w-7" />
                </span>
                <h2 className="text-base font-semibold tracking-tight text-ink">
                  Shaashaddaada 4K waa la wadaagayaa
                </h2>
                <p className="mt-1.5 text-sm text-ink-2">
                  Ardayda oo dhan waxay hadda si nadiif ah u arkayaan shaashaddaada. U gudub
                  casharkaaga (PDF, Slide, Code) — boggan ha ku soo noqon inta aad wadaagayso.
                </p>
                {shareSurface !== "browser" && (
                  <p className="mt-3 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs leading-relaxed text-warn">
                    Talo: si muraayad isku celcelinaysa aysan u dhicin, wadaag <b>window</b> ama{" "}
                    <b>tab</b> gaar ah (tusaale PowerPoint ama PDF) halkii aad ka wadaagi lahayd
                    shaashadda oo dhan.
                  </p>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button onClick={toggleScreenShare} className="btn btn-danger btn-sm">
                    <MonitorOff className="h-4 w-4" />
                    Jooji Screen Share
                  </button>
                  {/* Preview only for a tab share — a screen/window share would mirror itself */}
                  {shareSurface === "browser" && (
                    <button onClick={() => setShowSelfPreview(true)} className="btn btn-secondary btn-sm">
                      Eeg Preview
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Waiting placeholder when no video/screen is shared yet */}
            {((isHost && !screenOn && !camOn) || (!isHost && !showVideo)) && (
              <div className="animate-fade-up flex max-w-sm flex-col items-center px-6 text-center">
                <span className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-line-strong bg-surface text-ink-2">
                  <MonitorPlay className="h-6 w-6" />
                  {!isHost && connState !== "connected" && (
                    <span className="absolute -right-1 -top-1 h-3 w-3 animate-spin rounded-full border-2 border-line-strong border-t-ink" />
                  )}
                </span>
                <h2 className="text-base font-semibold tracking-tight text-ink">
                  {isHost ? "Diyaar baad tahay" : studentWait.title}
                </h2>
                <p className="mt-1.5 text-sm text-ink-2">
                  {isHost
                    ? "Riix “Share screen” si ardaydu u arkaan shaashaddaada — tayo sare oo nadiif ah."
                    : studentWait.body}
                </p>
              </div>
            )}

            {/* Overlay: live + viewers (top-left), like stream players */}
            <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-md bg-live px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                Live
              </span>
              <span className="flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                <Eye className="h-3 w-3" />
                <span className="font-mono">{viewerCount}</span>
              </span>
            </div>

            {/* Click-to-hear overlay when the browser blocks autoplay sound */}
            {audioBlocked && (
              <button
                onClick={unlockAudio}
                className="animate-fade-up absolute bottom-4 left-1/2 flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-canvas shadow-[0_10px_30px_-8px_rgb(0_0_0/0.9)] hover:bg-white"
              >
                <Volume2 className="h-4 w-4" />
                Riix si aad u maqasho codka
              </button>
            )}

            {/* Floating reactions */}
            <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 overflow-hidden">
              {reactions.map((r) => (
                <span
                  key={r.id}
                  className="reaction-float absolute bottom-4 text-2xl sm:text-3xl"
                  style={{ right: `${r.x}%` }}
                >
                  {r.emoji}
                </span>
              ))}
            </div>

            {/* Fullscreen Button */}
            <button
              onClick={toggleFullscreen}
              title="Shaashad buuxda"
              className="absolute right-3 top-3 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-black/50 text-ink-2 backdrop-blur-md transition-colors hover:text-ink"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            {/* Host PiP Camera when Screen Sharing */}
            {isHost && screenOn && camOn && (
              <video
                ref={pipVideoRef}
                autoPlay
                playsInline
                muted
                className="absolute bottom-4 right-4 h-24 w-36 rounded-xl border border-line-strong object-cover shadow-[0_12px_40px_-8px_rgb(0_0_0/0.9)] sm:h-32 sm:w-52"
              />
            )}
          </div>

          {/* Stream info bar */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas px-3 py-2.5 sm:px-4 lg:border-b-0 lg:border-t">
            <div className="flex min-w-0 items-center gap-3">
              <span className="relative shrink-0">
                <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-live bg-surface-3 text-xs font-semibold text-ink">
                  {initials(meeting.teacher_name)}
                </span>
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded bg-live px-1 text-[8px] font-bold uppercase leading-[13px] text-white">
                  Live
                </span>
              </span>
              <div className="min-w-0 leading-tight">
                <p className="truncate text-sm font-semibold text-ink">{meeting.teacher_name}</p>
                <p className="truncate text-xs text-ink-2">{meeting.title}</p>
                <span className="mt-1 inline-block rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-medium text-ink-2">
                  {meeting.subject}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3 text-xs text-ink-2">
              <span className="flex items-center gap-1 text-[#ff8b82]">
                <Users className="h-3.5 w-3.5" />
                <span className="font-mono font-semibold">{viewerCount}</span>
                <span className="hidden sm:inline">daawade</span>
              </span>
              {raisedCount > 0 && (
                <span className="flex items-center gap-1 text-warn">
                  <Hand className="h-3.5 w-3.5" />
                  <span className="font-mono">{raisedCount}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Chat / People panel */}
        {chatOpen && (
          <aside className="flex min-h-0 flex-1 flex-col bg-surface lg:w-[340px] lg:flex-none lg:border-l lg:border-line">
            <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-2">
              <TabBtn active={panelTab === "chat"} onClick={() => setPanelTab("chat")}>
                <MessageSquare className="h-3.5 w-3.5" />
                Chat
              </TabBtn>
              <TabBtn active={panelTab === "people"} onClick={() => setPanelTab("people")}>
                <Users className="h-3.5 w-3.5" />
                Dadka
                <span className="font-mono text-ink-3">{participants.length}</span>
              </TabBtn>
              <button
                onClick={() => setChatOpen(false)}
                className="icon-btn ml-auto"
                aria-label="Qari"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {panelTab === "chat" && (
              <>
                <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3">
                  <p className="mb-2 rounded-lg border border-line bg-canvas/50 px-3 py-2 text-[12px] leading-relaxed text-ink-3">
                    Ku soo dhowow chat-ka casharka <span className="text-ink-2">{meeting.title}</span>. Ixtiraam
                    macalinka iyo ardayda kale.
                  </p>
                  {messages.map((m) =>
                    m.role === "system" ? (
                      <p key={m.id} className="px-1 py-0.5 text-[12px] italic text-ink-3">
                        {m.text}
                      </p>
                    ) : (
                      <p key={m.id} className="rounded-md px-1 py-0.5 text-[13px] leading-relaxed hover:bg-surface-2">
                        <span className="mr-1.5 font-mono text-[10px] text-ink-3">{m.time}</span>
                        {m.role === "teacher" && (
                          <span className="mr-1 rounded bg-accent px-1 py-px align-[1px] text-[9px] font-bold uppercase text-white">
                            Macalin
                          </span>
                        )}
                        <span className="font-semibold" style={{ color: m.role === "teacher" ? "#9dbbf7" : nameColor(m.sender) }}>
                          {m.sender}
                        </span>
                        <span className="text-ink-3">: </span>
                        <span className="break-words text-ink">{m.text}</span>
                      </p>
                    )
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Reactions */}
                <div className="flex shrink-0 items-center gap-1 border-t border-line px-3 pt-2">
                  {REACTIONS.map((e) => (
                    <button
                      key={e}
                      onClick={() => sendReaction(e)}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-lg transition-transform hover:scale-110 hover:bg-surface-2 active:scale-95"
                      aria-label={`Dir ${e}`}
                    >
                      {e}
                    </button>
                  ))}
                </div>

                {isGuest && showNameForm ? (
                  <form onSubmit={submitName} className="shrink-0 space-y-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <label className="text-xs font-medium text-ink-2">
                      Magacaaga — macalinka iyo ardayda ayaa arkaya
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        autoFocus
                        maxLength={32}
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                        placeholder="Tusaale: Cabdiraxmaan Cali"
                        className="field py-2 text-[13px]"
                      />
                      <button type="submit" className="btn btn-accent px-3" aria-label="Ku biir">
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNameForm(false);
                        setPendingAction(null);
                      }}
                      className="text-xs text-ink-3 hover:text-ink-2"
                    >
                      Hadda maya — sii daawo
                    </button>
                  </form>
                ) : isGuest ? (
                  <div className="shrink-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <button
                      onClick={() => requireName("chat")}
                      className="btn btn-accent w-full"
                    >
                      Ku biir chat-ka
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <p className="mt-1.5 text-center text-[11px] text-ink-3">
                      Waad daawan kartaa adigoon magac gelin. Magac ayaa loo baahan yahay si aad u qorto.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={sendChat} className="flex shrink-0 gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                    <input
                      ref={chatInputRef}
                      type="text"
                      value={chatInput}
                      maxLength={500}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={`Qor fariin ahaan ${userName}…`}
                      className="field py-2 text-[13px]"
                    />
                    <button type="submit" className="btn btn-primary px-3" aria-label="Dir">
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </>
            )}

            {panelTab === "people" && (
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                <ul>
                  {named.map((p) => (
                    <li
                      key={p.peerId}
                      className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] hover:bg-surface-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-[10px] font-semibold"
                          style={{ color: p.role === "teacher" ? "#9dbbf7" : nameColor(p.name) }}
                        >
                          {initials(p.name)}
                        </span>
                        <span className="truncate font-medium text-ink">{p.name}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {p.handRaised && (
                          <span className="flex items-center gap-1 rounded-md bg-warn/15 px-1.5 py-0.5 text-[11px] text-warn">
                            <Hand className="h-3 w-3" /> Su&apos;aal
                          </span>
                        )}
                        <span className={`text-[11px] ${p.role === "teacher" ? "text-accent-ink" : "text-ink-3"}`}>
                          {p.role === "teacher" ? "Macalin" : "Arday"}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                {guestCount > 0 && (
                  <p className="mt-2 flex items-center gap-2 border-t border-line px-2.5 pt-3 text-xs text-ink-3">
                    <Eye className="h-3.5 w-3.5" />
                    +{guestCount} daawade oo aan weli magac gelin
                  </p>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <footer className="flex shrink-0 items-center justify-center gap-2 border-t border-line bg-canvas px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:gap-2.5">
        <button
          onClick={toggleMic}
          title={micOn ? "Aamusi" : "Fur makarafoonka"}
          className={`${ctrl} ${micOn ? "btn-secondary" : "btn-danger-soft"}`}
        >
          {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span className="hidden sm:inline">{micOn ? "Mute" : "Unmute"}</span>
        </button>

        {isHost && (
          <>
            <button
              onClick={toggleCamera}
              title="Kamarad"
              className={`${ctrl} btn-secondary ${camOn ? "" : "text-ink-2"}`}
            >
              {camOn ? <Video className="h-4 w-4 text-ok" /> : <VideoOff className="h-4 w-4" />}
              <span className="hidden sm:inline">Kamarad</span>
            </button>

            <button
              onClick={toggleScreenShare}
              className={`${ctrl} ${screenOn ? "btn-secondary text-ok" : "btn-primary"}`}
            >
              {screenOn ? <MonitorOff className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />}
              <span>{screenOn ? "Jooji share" : "Share screen"}</span>
            </button>
          </>
        )}

        {!isHost && (
          <button
            onClick={toggleHandRaise}
            className={`${ctrl} ${handRaised ? "bg-warn text-black hover:bg-[#f0b155]" : "btn-secondary"}`}
          >
            <Hand className="h-4 w-4" />
            <span className="hidden sm:inline">{handRaised ? "Deji gacanta" : "Gacan taag"}</span>
          </button>
        )}

        <button
          onClick={() => {
            if (chatOpen && panelTab === "chat") setChatOpen(false);
            else {
              setChatOpen(true);
              setPanelTab("chat");
            }
          }}
          className={`${ctrl} relative ${chatOpen && panelTab === "chat" ? "btn-primary" : "btn-secondary"}`}
        >
          <MessageSquare className="h-4 w-4" />
          <span className="hidden sm:inline">Chat</span>
          {unread > 0 && !(chatOpen && panelTab === "chat") && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-live px-1 font-mono text-[10px] text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>

        <span className="mx-1 hidden h-6 w-px bg-line-strong sm:block" />

        <button onClick={endMeeting} className={`${ctrl} btn-danger`}>
          <PhoneOff className="h-4 w-4" />
          <span>{isHost ? "Xir casharka" : "Ka bax"}</span>
        </button>
      </footer>
    </div>
  );
}

function initials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "?"
  );
}

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors ${
        active ? "bg-surface-3 text-ink" : "text-ink-3 hover:bg-surface-2 hover:text-ink-2"
      }`}
    >
      {children}
    </button>
  );
}
