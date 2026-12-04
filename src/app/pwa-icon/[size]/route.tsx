import { ImageResponse } from "next/og";

const ALLOWED = new Set([180, 192, 512]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size: raw } = await params;
  const size = ALLOWED.has(Number(raw)) ? Number(raw) : 192;
  const maskable = new URL(request.url).searchParams.has("maskable");

  // Maskable icons need the mark inside the 80% safe zone.
  const inner = maskable ? size * 0.56 : size * 0.78;
  const radius = maskable ? 0 : size * 0.22;

  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: maskable ? "#EDEDEE" : "#0A0A0B",
          borderRadius: radius,
        }}
      >
        <svg width={inner} height={inner} viewBox="0 0 32 32">
          <rect width="32" height="32" rx={maskable ? 0 : 8} fill="#EDEDEE" />
          <path d="M11 10.5v11l9.5-5.5L11 10.5Z" fill="#0A0A0B" />
          <circle cx="23" cy="9" r="2.5" fill="#F04438" />
        </svg>
      </div>
    ),
    {
      width: size,
      height: size,
      headers: { "Cache-Control": "public, max-age=604800, immutable" },
    }
  );
}
