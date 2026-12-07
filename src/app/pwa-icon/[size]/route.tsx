import { ImageResponse } from "next/og";

export const runtime = "edge";

const ALLOWED = new Set([180, 192, 512]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size: raw } = await params;
  const size = ALLOWED.has(Number(raw)) ? Number(raw) : 192;
  const maskable = new URL(request.url).searchParams.has("maskable");

  const inner = maskable ? size * 0.64 : size * 0.84;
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
          background: "#0F172A",
          borderRadius: radius,
        }}
      >
        <svg width={inner} height={inner} viewBox="0 0 36 36" fill="none">
          <path
            d="M19.5 11.2C17.9 9.8 15.8 9.2 13.6 9.6C9.6 10.3 7 13.8 7 18C7 22.2 9.6 25.7 13.6 26.4C15.8 26.8 17.9 26.2 19.5 24.8"
            stroke="#F8FAFC"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M16.5 25.8V10.2L26.5 25.8V10.2"
            stroke="#3B82F6"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="29.5" cy="7.5" r="2.2" fill="#EF4444" />
        </svg>
      </div>
    ),
    {
      width: size,
      height: size,
      headers: { "Cache-Control": "public, max-age=3600, must-revalidate" },
    }
  );
}
