// Issues LiveKit access tokens for the live room (SFU media: video, audio,
// screen share). Runs on the edge so it works on Cloudflare Pages.
//
// Env (server-only):   LIVEKIT_API_KEY, LIVEKIT_API_SECRET
// Env (public):        NEXT_PUBLIC_LIVEKIT_URL  (wss://<project>.livekit.cloud)
export const runtime = "edge";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

function b64url(data: ArrayBuffer | Uint8Array | string) {
  const bytes =
    typeof data === "string"
      ? new TextEncoder().encode(data)
      : data instanceof Uint8Array
      ? data
      : new Uint8Array(data);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signJwt(payload: Record<string, unknown>, secret: string) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${body}`));
  return `${header}.${body}.${b64url(sig)}`;
}

const bad = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export async function POST(req: Request) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret) return bad(503, "LiveKit is not configured");

  let body: { meetingId?: string; identity?: string; name?: string; teacherId?: string };
  try {
    body = await req.json();
  } catch {
    return bad(400, "Invalid JSON");
  }
  const meetingId = String(body.meetingId || "");
  const identity = String(body.identity || "").slice(0, 64);
  const name = String(body.name || "").slice(0, 32);
  if (!/^[0-9a-f-]{36}$/i.test(meetingId) || !identity) return bad(400, "Missing fields");

  // The lesson must exist and be live; only its own teacher may broadcast.
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/meetings?id=eq.${meetingId}&select=id,teacher_id,is_live`,
    { headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}` } }
  );
  const rows = (await res.json().catch(() => [])) as { teacher_id: string; is_live: boolean }[];
  const meeting = Array.isArray(rows) ? rows[0] : undefined;
  if (!meeting || !meeting.is_live) return bad(404, "Lesson not live");

  const isTeacher = Boolean(body.teacherId) && body.teacherId === meeting.teacher_id;
  const now = Math.floor(Date.now() / 1000);
  const token = await signJwt(
    {
      iss: apiKey,
      sub: isTeacher ? "host" : identity,
      name: name || (isTeacher ? "Macalin" : "Daawade"),
      nbf: now - 10,
      exp: now + 6 * 60 * 60,
      metadata: JSON.stringify({ role: isTeacher ? "teacher" : "student" }),
      video: {
        room: `cn251-${meetingId}`,
        roomJoin: true,
        canSubscribe: true,
        canPublish: true,
        canPublishData: false,
        // Students may only talk (mic); the teacher shares screen, camera and sound.
        canPublishSources: isTeacher
          ? ["camera", "microphone", "screen_share", "screen_share_audio"]
          : ["microphone"],
      },
    },
    apiSecret
  );

  return new Response(JSON.stringify({ token, url: process.env.NEXT_PUBLIC_LIVEKIT_URL }), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
